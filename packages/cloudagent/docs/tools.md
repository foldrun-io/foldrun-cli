# Tools

A tool is a folder describing something an agent may call: `tool.md`, and
beside it whatever the tool needs (its code, an OpenAPI document, `.graphql`
or `.proto` files). An agent grants it by name in `tools:`.

```
tools/email/               an API — tool.md is the whole of it
  └── tool.md
tools/bounce-verify/       your code — tool.md plus the program it runs
  ├── tool.md
  └── run.py
```

The shared header has four fields. `name` defaults to the file or folder
name, and `cloudagent check` warns if a declared name differs. `description`
says what it does and when to use it. When `owner` is unset, a project file
inherits the project’s owner, falling back to the organization’s owner. A shared
library file inherits the organization’s owner. `metadata` is a YAML map of your own
keys. File views and API responses can show it, and the runner ignores it.

Check reports an error if a skill's `SKILL.md` or a `tool.md` lacks a non-blank
`description`. The error blocks a new deploy. You can still restore an existing
revision that contains such a manifest.
`license` and `compatibility` apply to skills only.
CloudAgent reads the fields in `tool.md` to determine how to call the tool.

| written in `tool.md` | the tool is |
|---|---|
| `transport: script` and a fenced program | your code inside `tool.md` |
| `run: run.py` | your code, the program beside `tool.md` ([Script](#script--code-as-a-tool)) |
| `base: https://…` | an HTTP API ([HTTP](#http--an-api-as-a-tool)) |
| `url: https://…` with `operations:` or `mutations:` | a GraphQL API ([GraphQL](#graphql--a-graphql-api-as-a-tool)) |
| `url: wss://…` | a WebSocket ([WebSocket](#websocket--a-live-connection-as-a-tool)) |
| `target:` and `proto:` (or `reflection: true`) | a gRPC service ([gRPC](#grpc--a-grpc-service-as-a-tool)) |
| `command:`, or `url: https://…` alone | an MCP server ([MCP](#mcp--someone-elses-tools)) |

An older tool may still say `transport:` (or `type: http`). It is read only
where the fields cannot tell, and `cloudagent check` (`tool/transport-field`)
says which line to delete or what to write instead. A single-file
`tools/<name>.md` still loads; `cloudagent extract` moves a program written
inside one into its folder.

Nothing is callable until an agent names it. That is the whole security model:
reading one `agent.md` tells you its blast radius.

The smallest callable tool is one file. Save this as `tools/hello/tool.md` and grant `tools: [hello]`.

````markdown
---
name: hello
transport: script
description: Print a greeting
---

```js
console.log("Hello");
```
````

For this one-file form, keep `transport: script` so the runner reads the fence as code. The `tool/transport-field` warning describes how to split it into two files.

For a helper used by one skill, put the command in `skills/report/SKILL.md`, for example `python3 project/skills/report/scripts/check.py`. Grant the agent shell access with `tools: [code]` to run that command. For an agent with no shell grant, use the callable folder tool shown above.

## Use an OAuth connection

In **Add API** (REST, GraphQL, WebSocket or gRPC) or **Add MCP server**, set
**Sign-in** to **OAuth connection**. Pick a vault connection by name or
choose **Connect a new one…**. [Connect a service](oauth#connect-a-service)

The dialog writes the header reference into the tool file. If you edit the
file by hand, use your connection name in the same header.

```yaml
headers:
  Authorization: Bearer ${SERVICE_TOKEN}
```

The name can refer to a browser OAuth grant, client credentials, or a
service account. The runtime puts the access token in the outgoing header.
Bind sender-constrained tokens (DPoP or mutual TLS) to the service's host
so the egress proxy can supply the proof or client certificate. gRPC
supports site-bound mutual TLS tokens. DPoP-bound tokens require HTTP/1.1.

## What each tool is called

One title per tool, the same in `cloudagent`, the dashboard, `cloudagent runs`
and `cloudagent report`. A title is for reading: where you write or match a tool
(`tools:`, hook matchers, `limits:` keys, `--json` and the recorded call) the
code name stays. A tool of your own (an MCP server's, a script's) is its own
name in words, never one of these titles. The place is the quiet tag at the end
of a line ([in the session](code#in-the-session)); "no tag" means the tool never
carries one, and a `/where cloud` turn says cloud once and tags nothing.

| Title | Code name(s) | Where it runs |
|---|---|---|
| Read | `Read` | no tag |
| Find | `Glob` | no tag |
| List | `LS` | no tag |
| Search | `Grep` | no tag |
| Write | `Write` | no tag |
| Edit | `Edit`, `MultiEdit`, `NotebookEdit` | no tag |
| Run | `Bash`, `BashJob`, `bash`, `bash_outside` | sandbox; outside sandbox (`bash_outside`, or the sandbox off) |
| Run | `code_execution` | cloud (a fresh sandbox of its own, no network) |
| Run | `cloud_jobs` | cloud (waiting for jobs too) |
| Install | `install`, `mcp__foldrun_install__install` | sandbox / outside sandbox |
| Find symbol | `Symbols`, `symbols`, `mcp__foldrun_symbols__symbols` | no tag |
| Search the web (Fetch, Browse by its action; `web_search`, `web_fetch` and `web_browse` name it themselves; a bare `web` call is plain Web when neither the recorded display nor the input names the action) | `web`, `web_search`, `web_fetch`, `web_browse`, `WebSearch`, `WebFetch` | cloud; outside sandbox from this computer (`/where web here`) |
| Extract (Transcribe for audio and video; granted by `text`) | `extract_text`, `mcp__foldrun_text__extract_text`, `file_extract` | cloud / outside sandbox |
| Read docs | `docs`, `docs_read` (CloudAgent's own docs too, library `cloudagent`) | cloud |
| Generate | `video` (`generate` and `file_generate` are reserved for the `generate` tool, not shipped yet) | cloud / outside sandbox |
| Debate | `debate`, `model_debate`, `mcp__foldrun_second__debate` | cloud / outside sandbox |
| Review | `review`, `code_review`, `mcp__foldrun_second__review` | cloud / outside sandbox |
| Ask you | `ask`, `ask_person`, `mcp__foldrun_ask__ask_person` | no tag |
| List peers | `peers_list`, `mcp__foldrun_peers__peers_list` | no tag |
| Message a peer | `peers_message`, `mcp__foldrun_peers__peers_message` | no tag |
| Recall runs | `recall_runs`, `mcp__foldrun_history__recall_runs` | no tag |
| Read run | `read_run`, `mcp__foldrun_history__read_run` | no tag |
| Recall desk runs | `recall_desk_runs`, `mcp__foldrun_desks__recall_desk_runs` | no tag |
| Read desk run | `read_desk_run`, `mcp__foldrun_desks__read_desk_run` | no tag |
| Search files | `search_files`, `mcp__foldrun_search__search_files` | no tag |
| Todos | `TodoWrite`, `todo_write`, `todo_read` | no tag |
| Delegate (`Delegate <name>` only for a declared `delegate_<name>`, recorded as `mcp__foldrun_delegate__delegate_<name>`; `Agent`, `Task`, `agent` and `delegate` are plain Delegate) | `Agent`, `Task`, `agent`, `delegate`, `delegate_<name>`, `mcp__foldrun_delegate__delegate_<name>` | sandbox / outside sandbox / cloud |
| Consult `<name>` | `consult_<name>` | varies |
| Call `<owner>` | `mcp__foldrun_apis__call_<api>` (a generic API call), `mcp__foldrun_apis__<api>_<operation>` (a typed operation) | varies |
| Message (Message remote when it names a declared `remotes:` entry) | `a2a_send` | cloud |
| Task status | `a2a_status` | cloud |
| Reply | `a2a_reply` | cloud |
| Cancel task | `a2a_cancel` | cloud |
| Message a session | `session_send`, `mcp__foldrun_peers__session_send` | no tag |

### Engine tool inputs

By default the engine loads `MultiEdit`, `BashJob` and `Symbols` on demand.
Call `tool_search` with, for example, `{"query":"MultiEdit"}`, then use the
tool on the next model call. Search only finds tools the agent already has.

| Tool | Inputs |
|---|---|
| `Read` | Supply `file_path`. For text, `offset` is the first line (starting at 1) and `limit` is the line count. `allow_large: true` allows a larger text read up to the available context. For PDFs use `pages: "3"` or `pages: "2-5"`, up to 20 pages per call. |
| `Write` | Supply `file_path` and the complete `content`. |
| `Edit` | Supply `file_path`, `old_string` and `new_string`. The old text must match once unless `replace_all: true`. |
| `MultiEdit` | Give `file_path` once at the top level and an `edits` array of 1–50 `{old_string, new_string, replace_all?}` entries. Each replacement sees the previous change in that file. If any replacement fails, nothing is written. |
| `Glob` | Give a `pattern` and optional `path`. A pattern without a slash such as `*.ts` matches only in the search folder. Use `**/*.ts` to include subfolders. Most recently modified files come first. |
| `Grep` | Give a regex `pattern` and optionally `path`, `glob` or a file `type` such as `py`. Use `-i` for case-insensitive matching and `multiline` to match across lines. `output_mode` accepts `files_with_matches` (default), `count` or `content`. In `content`, `-n` shows line numbers by default, `-o` prints only matches, `-B` and `-A` add lines before and after, and `-C` or `context` sets both. All modes skip `offset` entries before applying `head_limit`. |
| `Bash` | Give `command` and optionally `description`, a foreground `timeout` in milliseconds or `run_in_background: true` to get a job ID. |
| `BashJob` | Give `job` and an `action`. Use `wait` to read new output, `input` with `stdin` to send text, or `stop` to end the job. For `wait` and `input`, `timeout` sets the wait in milliseconds. Zero polls immediately. |

After `Write`, `Edit` or `MultiEdit` saves a file, syntax problems are
reported as warnings. The saved changes stay in place.

## `outward: true` — the tool changes something that is not ours

A tool that sends, posts, buys, publishes or uploads says so in its own
frontmatter:

```yaml
---
name: lawyer_send
description: Send a document to the lawyer when asked to deliver it.
outward: true
run: send.py
---
```

Nothing changes at run time. What changes is `check`: an agent in a flow that is
granted an outward tool must have a `verify:` the runtime can fail on, or a
gate (`!` or `ask:`). Neither, and `cloudagent check` fails, naming the agent —
this is the gate. A `deploy` also **warns**, naming the agent, but still goes
through: `check` is where the line is drawn, so run it before you push.

The reason is in the failure it prevents. An agent that sent nothing and an agent
that sent everything both end the same way — reported as done — unless
something other than the agent says otherwise. A receipt file, a ledger row,
the reply's own verdict line: any of them is enough. So is a person.

## HTTP — an API as a tool

```yaml
---
name: google-ads
description: The Google Ads API. GET /customers/… to read; POST to mutate.
base: https://googleads.googleapis.com/v18
methods: [GET, POST]
headers:
  Authorization: Bearer ${GOOGLE_ADS_TOKEN}
---
```

| field | |
|---|---|
| `base` | the URL every call is relative to. `${FOLDRUN_API_URL}` is this install's own API (`base: ${FOLDRUN_API_URL}`), so a tool that reads the organization's runs never names a host; a base naming it on an install that has no public address is reported unavailable |
| `methods` | the verb allowlist — a tool that declares none is read-only |
| `headers` | `${SECRET}` placeholders, resolved host-side at call time |
| `query` | query parameters appended to every call — for an API that carries its key in the query string; a `${SECRET}` is resolved host-side |
| `timeout` | seconds a call may take; without one the call runs until it finishes |
| `rate` | calls per second from one agent — `5/s`, `100/m`; a call over the limit waits, it does not fail |
| `openapi` | a URL or file; turns one generic tool into typed ones, one per operation |
| `operations` | only these operations, by `operationId` or `METHOD /path`; the generic tool is withheld. It fails closed: if the document does not load or none of them resolve, the API has no tools that run, never the generic one. Keep an allowlisted document in the project, so a vendor renaming an operation cannot empty it |

**The body is the manual.** Everything under a `tool.md`'s frontmatter goes
to the model with the tool, after `description:` — how to call it, what it
refuses, what its output means, examples of a call (up to 6,000 characters;
a longer body is cut there and says so). A single-file tool's fenced program
is code, not guidance, and stays out. This holds for script and HTTP tools
alike, project or library.

The model never sees a credential — the host substitutes it as the request
goes out. The method allowlist protects against the agent; the key's own scopes
protect against everyone else, so pair a read-only tool with a read-only key.

## GraphQL — a GraphQL API as a tool

```yaml
---
name: github
description: GitHub's issues and pull requests. Read them; close one when asked.
url: https://api.github.com/graphql
headers:
  Authorization: Bearer ${GITHUB_TOKEN}
operations: [issues.graphql]
---
```

`tools/github/issues.graphql`, beside the tool file:

```graphql
"""A repository's open issues, newest first."""
query listIssues($owner: String!, $name: String!, $first: Int = 20) {
  repository(owner: $owner, name: $name) {
    issues(first: $first, states: OPEN, orderBy: {field: CREATED_AT, direction: DESC}) {
      nodes { ...IssueBits }
    }
  }
}

mutation closeIssue($id: ID!) {
  closeIssue(input: {issueId: $id}) { issue { id state } }
}

fragment IssueBits on Issue { id number title url }
```

Each named query and mutation becomes **one typed tool**, its variables the
tool's arguments (`github_listIssues` takes `owner`, `name` and `first`;
`String`, `Int`, `Float`, `Boolean` and `ID` are typed, a list, an input
object or an enum is passed as the JSON value it is). A `"""…"""` above an
operation is the tool's description; it is not sent to the server, so a
server on an older GraphQL reads the document too. An operation is sent as
itself plus the fragments it uses from the same document.

| field | |
|---|---|
| `url` | the endpoint every operation is POSTed to (GraphQL over HTTP: `{query, variables, operationName}` as JSON) |
| `headers` | as an HTTP tool's: `${SECRET}` resolved host-side, and a secret bound to the endpoint's host never enters the sandbox — the egress proxy fills it |
| `operations` | named queries and mutations, each a tool: inline documents, or `.graphql` / `.gql` files beside the tool file (in its folder; in `tools/` for a single-file tool), never a path outside it. The key written at all — even empty — means only these: the generic tool is withheld, and a list that resolves nothing leaves the tool with no tools that run, never the generic one |
| `mutations` | `true` lets the generic query tool send a mutation. Without it the generic tool is read-only: a document holding a mutation anywhere is refused before anything is sent. A mutation you list under `operations:` is always offered — listing it is the permission |
| `persisted` | `apq` — Automatic Persisted Queries: each call sends the query's SHA-256 first and the whole document only when the server answers `PersistedQueryNotFound` (with no `data`: an answer that has data ran, and is never sent again). A server that answers `PersistedQueryNotSupported` is asked plainly for the rest of the agent's work |
| `rate`, `timeout` | as an HTTP tool's |

**No list: a query tool and the schema.** Without `operations:` the agent
gets `<tool>_query` (a document of its own, with `variables` and
`operationName`; read-only unless `mutations: true`) and `<tool>_schema`,
which reads the schema by introspection and gives it as SDL, whole or one
`type` at a time — read once per agent in a run, and kept in a file the agent reads in
parts when it is long. A server that turns introspection off still answers
`<tool>_query`; give such an API an `operations:` list.

The operation list, the read-only guard and `limits:` hold the agent's tool
calls; an agent that can run code reaches the same host on its own, and a
secret bound to it is filled there too — so, as for an HTTP tool, pair a
read-only tool with a read-only key.

An answer that carries `errors` and no `data` is an error to the agent, also
under HTTP 200; partial data with errors comes back as it is. Subscriptions
are not offered as typed tools; a subscription runs over a
[WebSocket tool](#websocket--a-live-connection-as-a-tool) to the same server,
with `protocols: [graphql-transport-ws]`. Calls
count under the tool's name in [`limits:`](#limits--how-many-calls-an-agent-may-make)
— `github: 30` caps every operation of it together, as an OpenAPI tool's
operations are counted. `cloudagent check` parses every document as the runtime
will and names what will not become a tool
([config/graphql-operations](checks#config-graphql-operations)).
`cloudagent tool new <name> --transport graphql` (or **New → GraphQL API** in
the dashboard) writes one to start from. Its Test button runs one of the
listed queries with the variables you type (never a mutation), or reads the
schema when there is no list; an answer that is not GraphQL (a login page)
fails it.

## WebSocket — a live connection as a tool

```yaml
---
name: prices
description: Live prices. Subscribe to a pair, then read the ticks.
url: wss://stream.example.com/v1
headers:
  Authorization: Bearer ${PRICES_TOKEN}
protocols: [v1.json]
timeout: 30
---

Send `{"op":"subscribe","pair":"BTC-USD"}`; the server answers
`{"type":"subscribed"}`, then sends `{"type":"tick",…}` until the agent's work ends.
```

The agent gets two tools on **one socket for the agent's work**: `prices_send` sends
one message and `prices_read` returns what arrived since the last read. The
socket opens at the first call (an agent that never calls the tool never
connects) and closes when the agent's work ends.

- **`<tool>_send`** — `message` (text as is; JSON written as a string, or
  base64 with `base64: true` for a binary message). With `wait_for` it waits
  for a reply that matches and returns it: `contains` (the text includes it),
  and/or `path` with `equals` (a JSON field — `$.type`, `$.data.id`,
  `$["key"]`, `$.items[0]` — equals the value; without `equals`, the field
  only has to be there). Without `wait_for` it returns once the message is
  sent, and replies wait for a read.
- **`<tool>_read`** — oldest first, at most `max` (default 20). With nothing
  waiting it waits up to `wait` seconds for the first (default 5); with
  `until` (the same match) it waits for a message that matches and returns
  everything up to it.

Each answer ends by saying how many messages are still waiting, how many
were dropped, and whether the server closed the socket (with its code and
reason). A closed socket opens again at the next call.

| field | |
|---|---|
| `url` | the `ws://` or `wss://` address the socket opens, kept exactly as written. A secret is never written here: nothing fills it |
| `headers` | the opening request's headers: `${SECRET}` resolved host-side, and a secret bound to the URL's host never enters the sandbox — the egress proxy fills it in the opening request |
| `query` | query parameters added to the address — for a server that takes its key in the query string; a `${SECRET}` is resolved the same way |
| `protocols` | subprotocols to offer (`Sec-WebSocket-Protocol`), in order; the server's choice must be one of them |
| `timeout` | the most one call waits for a reply or a message, in seconds (default 30, never past 120) |
| `rate` | sends per second from one agent, as an HTTP tool's calls; a send over it waits |

**A secret goes only over `wss://`.** A tool that would send one over plain
`ws://` refuses to open, and `cloudagent check` says so
([config/websocket](checks#config-websocket)). In a sandbox the socket opens
through the egress proxy's forward door: for a host a secret is granted to,
the proxy fills `${NAME}` in the opening request, so a bound value never
enters the sandbox; private and internal addresses are refused there, and
from the dashboard by the same guard an HTTP tool's request meets. After the
handshake the frames are passed through unread — which is why a secret rides
in `headers:` or `query:`, never in a message, and why an agent should be
given a key no wider than what it may do.
The same holds for what comes back: a server that repeats a bound secret
in a message says it to the agent, as an HTTP answer would. In a sandbox,
use `wss://`: the proxy ends TLS for a host a secret is granted to and for
every host of a run held to its own hosts, and a plain `ws://` handshake
cannot pass there (it passes only where the proxy tunnels unread). An
address never carries a `user:password`.
A secret in `query:` that the proxy fills goes into the address as it is
stored, unencoded: one holding `+`, `&` or `#` belongs in `headers:`. In a
test run (`cloudagent run --test`) `<tool>_send` is refused — a message could
change something — and `<tool>_read` still reads.

**What is held.** One message is at most 1 MiB either way (a frame
announcing more closes the socket before it is read); unread messages are
kept to the newest 500 (8 MiB), and the answer says how many went; a read
returns at most 100; an agent opens the socket at most 5 times, so a server
that keeps closing it is not called for ever. No compression is offered.
What the server sends is shown with every secret value the tool holds
masked. Calls count under the tool's name in
[`limits:`](#limits--how-many-calls-an-agent-may-make) — `prices: 50` caps
sends and reads together.

A GraphQL subscription is a WebSocket tool too: `url:` the server's
WebSocket endpoint, `protocols: [graphql-transport-ws]`; send
`{"type":"connection_init"}` waiting for `connection_ack`, then
`{"id":"1","type":"subscribe","payload":{"query":"subscription { … }"}}`
and read the `next` messages.

`cloudagent tool new <name> --transport websocket` (or **New → WebSocket** in
the dashboard) writes one to start from. Its Test button opens the socket
and shows what the server sends in a few seconds; type a message and it is
sent once, with its first reply shown (`cloudagent tool test <name>
--message '…'`).

## gRPC — a gRPC service as a tool

```yaml
---
name: billing
description: Invoices in the billing service. Read them; void one when asked.
target: billing.example.com:443
proto: [billing.proto]
headers:
  authorization: Bearer ${BILLING_TOKEN}
methods: [Invoices/GetInvoice, Invoices/ListInvoices, Invoices/VoidInvoice]
---
```

`tools/billing/billing.proto`, beside the tool file:

```protobuf
syntax = "proto3";
package billing.v1;

service Invoices {
  // One invoice by its id.
  rpc GetInvoice(GetInvoiceRequest) returns (Invoice) {
    option idempotency_level = NO_SIDE_EFFECTS;
  }
  // Every invoice of a customer, one message each.
  rpc ListInvoices(ListInvoicesRequest) returns (stream Invoice) {
    option idempotency_level = NO_SIDE_EFFECTS;
  }
  rpc VoidInvoice(VoidInvoiceRequest) returns (Invoice);
}
```

Each method becomes **one typed tool**, its request message the tool's
arguments in the protobuf JSON form (`billing_GetInvoice` takes the fields
of `GetInvoiceRequest`; a method name two services share gets its service in
front, `billing_Invoices_GetInvoice`; an `int64` is a string, an enum its
name, a nested message an object). The comment above a method is the tool's
description. A method marked `idempotency_level = NO_SIDE_EFFECTS` is a
read; any other may change something. A **unary** method answers one
message as JSON; a **server-streaming** one is read to the end or until
`max_messages`, and the answer says when more were left unread. Client
streaming and bidirectional methods are not offered (they need a
conversation the tool call cannot hold) and `cloudagent check` says so.

| field | |
|---|---|
| `target` | `host:port` of the server (443 when left out). TLS unless `plaintext: true` |
| `proto` | `.proto` files beside the tool file (in its folder), never a path outside it; imports between them are followed (a file reached only by Edition 2024's `import option` is read and checked, never offered), and the well-known `google/protobuf/*` types are built in. A file that cannot be read or does not parse, or two methods whose tool names would be the same, and the tool offers nothing until it is fixed; so does a tool name another tool of the agent already has |
| `reflection` | `true` instead of `proto:` — the server describes itself (gRPC server reflection, v1 then v1alpha): the agent gets `<tool>_methods`, which lists what the server offers, and `<tool>_call`, which calls one of them by name |
| `services` · `methods` | only these: `services:` by name, `methods:` as `Method`, `Service/Method` or `pkg.Service/Method`. The key written at all — even empty — means only these, and a list that resolves nothing leaves the tool with no tools, never every method |
| `headers` | the call's metadata: `${SECRET}` resolved host-side, and a secret bound to the target's host never enters the sandbox — the egress proxy fills it. Lower-case names; `grpc-*`, `content-type`, `te` and the HTTP/2 pseudo-headers are refused |
| `plaintext` | `true` for a server without TLS (a sidecar, a test server). A secret bound to sites is never sent over it |
| `max_messages` | how many messages a server-streaming call reads (default 100, at most 1000). One message may be up to 4 MiB, a whole answer 16 MiB |
| `rate`, `timeout` | as an HTTP tool's; `timeout` is the call's gRPC deadline (60 seconds when left out) |

A run's call goes out through the egress proxy as HTTP/2 over the CONNECT
tunnel: the proxy checks the host against the agent's `network:`, fills a
bound secret only over TLS, and records each call (`gRPC host/path → grpc N`)
on the run's trail. What comes back is passed through unread: a server that
repeats a bound secret says it to the agent, as an HTTP answer would, so give
the tool a key no wider than what it may do. Every gRPC status is
returned to the agent by name (`NOT_FOUND: no such invoice`), never thrown.
A unary method waits for the server's final status, and an answer that does
not decode as its message type is an error. A **test run** calls only the
methods marked a read; any other is answered "not called" and nothing is
sent. A method name two packages share is given in full
(`billing.v1.Invoices/GetInvoice`).

Calls count under the tool's name in [`limits:`](#limits--how-many-calls-an-agent-may-make)
— `billing: 30` caps every method of it together. `cloudagent check` reads the
`.proto` files as a run will and names what will not become a tool
([config/grpc-proto](checks#config-grpc-proto)).
`cloudagent tool new <name> --transport grpc` (or **New → gRPC service** in the
dashboard) writes a folder with `tool.md` and a `.proto` to start from. Its
Test button calls one method the `.proto` marks a read, with the fields you
type (never one that might change something); with no method it runs the
server's standard health check (`grpc.health.v1.Health/Check`), or for a
reflection tool lists the methods the server offers. A server without a
health service still passes (it answered gRPC); an answer that is not gRPC
fails it.

## Script — code as a tool

```yaml
---
name: sql
run: run.py
description: >
  Run SQL over CSV and JSON files in the working directory. Use whenever the
  answer is a number: totals, averages, joins, de-duplication.
args:
  query: The SQL — one SELECT or WITH statement
  files: Comma-separated .csv / .json paths, one table each
timeout: 120
runtime:
  packages: [pandas]
---
```

| field | |
|---|---|
| `run` | the program beside this file. Omit it and a fenced code block in the body is the program (the single-file form) |
| `args` | each argument and what it means — this is what the model reads |
| `timeout` | seconds; without one the program runs until it finishes |
| `galleryWeb` | The parser sets this flag automatically when it recognizes the gallery `web` tool. Leave it out of frontmatter. |
| `interpreter` | what runs the file — `python3`, `bash`, `node` — when the extension does not say, or says wrong. `python3` (or `python`) means the tool's own environment when it has a `runtime:`, not the image's bare python |
| `secrets` | the vault names the program reads, `[RESEND_API_KEY, EMAIL_FROM]` — granting the tool grants them, so the agent does not list them again; or `proxied` when the program sends through the egress proxy itself (reads `FOLDRUN_EGRESS`, sends `${NAME}`); the default, `materialised`, puts the real values in its environment. The names the agent's own model call uses (`ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`, `ANTHROPIC_BASE_URL`, `ANTHROPIC_CUSTOM_HEADERS`, the `ANTHROPIC_*_MODEL` tiers, `CLAUDE_CODE_OAUTH_TOKEN`, `FOLDRUN_MODEL_KEY`) never replace the model's own settings, and `cloudagent check` warns: script and API tools and `verify:` get the declared value under that name, but the agent's own shell sees the model's — give it another name (`MY_ANTHROPIC_KEY`), or run the model on it with `provider:` |
| `outward` | `true` when the program makes something happen outside — sends, posts, orders. On a [test run](runs#test-runs) an agent granting it is handed no real secret at all, whatever their names |
| `test_mode` | `allow` for a reader that happens to use a send-capable secret (a Business Profile reader on the same token the poster uses): on a test run the agent still gets the real values. An `outward` tool granted to the same agent wins. Parsed as `testMode` |
| `runtime` | interpreters and packages, merged into the agent's environment |
| `network` | the sites its program reaches, `[api.example.com, *.cdn.example.com]` — sites only, no scheme or path. Granting the tool adds them to the agent's [network](network) list, the way an `apis:` base or a bound secret's site is added, so an agent on `trusted` or `none` reaches them without naming them — granting the tool is the declaration. The level (`open`, `trusted`, `none`) stays the agent's to set. `cloudagent check` reports a value that is not a site, or a level written where a site goes |

A folder tool may declare its dependencies the way its ecosystem does
instead: a `requirements.txt` beside the program counts as
`runtime: packages:`, and a `package.json`'s `dependencies` count as
`runtime: npm:`. Both merge with any `runtime:` in `tool.md`, so a tool copied
out of a repository keeps working. `cloudagent check` warns when a program
imports a package nothing declares — the tool that runs on the laptop that
happens to have it and fails on its first platform call.

A `requirements.txt` is read for its requirements. A line ending in a
backslash joins the next, as `pip-compile` writes its pins. Options are not
applied — `-r`, `-e`, an index URL, a pin's `--hash` — and the build log
names them: a hash-pinned file installs its pins without hash checking, and
says so. A line with an environment marker (`; python_version < "3.11"`) or
a `name @ url` is refused, with a line in the log.

`args` descriptions are the tool's interface. Write them for someone who has
never seen the program, and say when to use the tool in `description` — that
sentence is what decides whether it gets called at all.

The program gets each argument the agent fills in as a long flag,
`--<name> <value>`: the tool above runs as
`run.py --query "SELECT …" --files sales.csv`. An argument left out or empty
is not passed, so give optional ones a default in the program. What it
prints, stdout and stderr together, is what the agent reads back.

## MCP — someone else's tools

```yaml
---
name: linear
description: Read and update Linear issues when tracking project work.
url: https://mcp.linear.app/mcp
headers:
  Authorization: Bearer ${LINEAR_TOKEN}
---
```

Both transports the SDK supports: a local process (`command:`, with `args:` and
`env:`) or a remote endpoint (`url:`, with `headers:`). Every tool the server
exposes reaches the agent that grants it. `mcpServers:` in an agent's own
frontmatter is the inline spelling of the same thing.

A remote server is called with MCP's Streamable HTTP transport, the one the
current spec names. For a server that uses the older SSE transport, add
`type: sse` on a runtime that supports it. Core 80.0.0 uses Streamable HTTP
for remote tool files even when they specify `type: sse`. `${NAME}` works in `url:` and `headers:` alike. A secret **bound to
the server's host** ([Bound to sites](secrets#bound-to-sites)) never enters
the sandbox: the sandbox's copy of the server's URL and headers holds
`${NAME}`, and the egress proxy fills it in requests to that host and no
other. An unbound secret is filled before the agent starts, so the sandbox
holds its value — bind a key you would not hand the agent.

A server that came in a [plugin](plugins) is a folder tool with `plugin:` in
its `tool.md` and the plugin's files beside it. Its `command:` may then be one
of those files (`./bin/server`), started in the tool's folder or in `cwd:`,
with `${PLUGIN_ROOT}` and `${PLUGIN_DATA}` filled in `args:`, `env:` and `cwd:`.

### An MCP server that signs in with OAuth

Most hosted MCP servers (an issue tracker's, a wiki's) do not take a fixed
key: they expect the client to sign in. Connect one once from its URL —
Settings → Secrets & connections → Connections → **MCP server — OAuth sign-in**, or

```sh
cloudagent connect LINEAR --mcp https://mcp.linear.app/mcp
```

CloudAgent reads the server's protected resource metadata (RFC 9728), finds its
authorization server, registers itself there (its client ID metadata
document, or dynamic registration, RFC 7591), and opens the consent page.
The token is asked for that server alone (RFC 8707), refreshed when it nears
expiry if the server issued a refresh token, and the secret is bound to the server's host, so the sandbox holds only
`${LINEAR}` and the egress proxy fills it. Select that connection under **Sign-in**
in **Add MCP server**, or use this header when defining the server by hand.

```yaml
---
name: linear
description: Read and update Linear issues when tracking project work.
url: https://mcp.linear.app/mcp
headers:
  Authorization: Bearer ${LINEAR}
---
```

A server that lets no app register itself needs one you register there by
hand, as a public client: `--client-id`, with the redirect URL the
Connections form shows (a confidential app with a secret is saved by hand
with its own URLs and connected with `--client`). The server's
authorization server must send `iss` on its answers (RFC 9207), so CloudAgent
can tell its answer from another server's; one that does not is refused.
The token is asked for the exact resource the server's metadata names, and
the connection is bound to that host alone, replacing any sites the name
had. Any connection kind works the same way in a server's `headers:`,
`url:` or `env:`: what is filled in is always the live value (an access
token), never the stored refresh token or client secret; a connection named
in a local server's `env:` is not filled.

## The library — define it once

```
<organization>/library/
├── tools/<name>.md
├── skills/<name>/SKILL.md
├── knowledge/ · memory/
```

Resolution is **nearest wins**: an agent's own beats its project's, which beats
the organization library. So a shared integration is defined once for the whole
organization and rotating its credential is a single edit — and a project can
still shadow it by defining the same name locally.

The organization sidebar's shared pages (Tools, Hooks, Skills, Knowledge, Memory) list, for every shared file, which agents granted it and
where a nearer copy overrides it. That list is the blast radius of changing it.

## The gallery — platform-maintained tools and skills

Every tool and skill the platform ships is **available in every organization
from the start**. An agent grants a tool the way it grants anything —
`tools: [web]` in its `agent.md` — and a skill by naming it,
`skills: [modern-website]`; it runs, with nothing installed first. The
gallery is a shelf beneath your organization library, laid down on the box at
boot, so a platform upgrade reaches every organization at once.

**Installing** is still there, and it means something narrower now: it
copies the tool or skill into your organization library (or one project), and
your copy shadows the platform's by name. A copy you have **not edited**
follows the gallery: every platform deploy brings it to the current
version. A copy you **have** edited is yours and is never changed under
you. The organization's Tools and Skills pages mark each copy **gallery · current** or
**gallery · differs**, with a one-click *update to gallery version* for an
edited copy — it writes the current files through the revision log, so
your version is one revision back. **New** on the organization's Tools or Skills page offers each
gallery entry as a template to start your own from. Nothing from the
gallery reaches an agent until its `agent.md` names it — a gallery skill is
not one of the skills an agent with no `skills:` list inherits.

**On a laptop** the shelf comes from the platform you are signed in to.
`cloudagent run` and `cloudagent eval` fetch the gallery before they start and keep
a copy under `~/.foldrun/gallery/<host>/`, so an agent granting `web`
runs locally exactly as it does on a deploy, with the same lookup order: the
project's copy, then the organization library's, then the shelf. Offline, the
last copy is used and the run says so. `cloudagent gallery` lists the shelf and
marks which entries your organization keeps its own copy of, `cloudagent gallery pull`
refreshes the copy by hand, and `cloudagent gallery upgrade <name>` is the
organization page's *update to gallery version*. A browser tool also needs
Playwright on the laptop (`npm i -g playwright@1.63.0`, then `npx playwright
install chromium`); `web action=browse` finds it globally, Homebrew's included, or
in the project, and says how to install it when it is missing.

| tool | what it does | the key it needs |
|---|---|---|
| `web` | the web, as eight actions: search, fetch, browse, crawl, map, extract, answer, monitor — [Reaching the web](#reaching-the-web) | none |
| `docs` | a library's current documentation and code examples, pinned to a version, from Context7's index — [Library docs](#library-docs--docs) | none; your own `CONTEXT7_API_KEY` for a higher limit |
| `video` | motion graphics and video written as React code with Remotion: start a project, render a frame, render the video — [Video](#video--video) | none (Remotion's own licence applies) |

| skill | what it is for |
|---|---|
| `modern-website` | building a modern, high-end website or app: Astro for content sites and Next.js for apps when nothing is named, the current stack, design, bundled assets, the launch checks |
| `motion-video` | motion graphics and short videos with the `video` tool: scenes, easing, stills before renders, video on a website |
| `slides` | a slide deck with the [`generate`](generate) tool: the story first, then layouts, charts, tables, pictures and notes, as an editable .pptx and a PDF, in Persian or English |
| `design` | one finished page with the `generate` tool, as a picture or a PDF: posters, social posts, menus, cards, certificates |
| `whiteboard` | an idea as one clear diagram with the `generate` tool: processes, architectures, timelines, org charts |
| `xlsx` | Excel spreadsheets with openpyxl and pandas: live formulas, inputs in one place, number formats, tables, a recalculation check with LibreOffice when it is installed |
| `docx` | Word documents with python-docx: styles, lists, tables, images, page setup, and edits to someone's file that keep its formatting |
| `pptx` | slide decks with python-pptx or PptxGenJS: 16:9, text that fits, native charts, speaker notes, every slide looked at before it ships |
| `pdf` | PDFs from HTML (Chromium) or ReportLab; merge, split, rotate and fill forms with pypdf; text and tables out with pdfplumber |
| `data-analysis` | CSV and Excel analysis with pandas and matplotlib: typed loading, cleaning that counts what it changed, summaries, charts, result files |
| `skill-creator` | writing a CloudAgent skill: folder shape, frontmatter, a description that gets picked, proving it with an eval |
| `mcp-builder` | an MCP server with the official TypeScript or Python SDK: tool design, a stdio test, adding it to an agent at a pinned version |
| `webapp-testing` | testing a web app with Playwright: start the dev server, wait for it, act by role, screenshot, fail on console errors |

The skills carry code an agent copies; the packages they use are named in
each one, pinned, for the agent's `runtime:` (or the `install` tool), and all
of them are open source (MIT, BSD, Apache-2.0 and the like). The document
skills (`xlsx`, `docx`, `pptx`, `pdf`) write the file with code; for a
standard one, `slides`, `design` and the [`generate`](generate) tool are
quicker and look better, and these stay for what a template cannot express.

The gallery is deliberately small: capabilities that are hard to build from
a plain HTTP call and that agents building things keep reaching for.
**Everything else you integrate yourself**, as your own tool in the
library: Slack, GitHub, Stripe, email, a CRM, your own service. An `apis:`
block turns an OpenAPI or a base URL into a tool; a folder tool runs a
script. Credentials come from your vault, declared under the agent's
`secrets:`, and the value never appears in a file. A gallery tool that
calls a third party carries no platform key: it works without one where the
third party allows, and uses your own from the vault when you add one. See
[HTTP — an API as a tool](#http--an-api-as-a-tool) and [Script — code as a tool](#script--code-as-a-tool).

### Library docs — `docs`

```yaml
tools: [docs]
```

```
docs action=search library=next.js query="metadata and Open Graph images"
docs action=get library=/vercel/next.js version=16 query="generateMetadata and opengraph-image"
```

`search` turns a name into Context7 library ids, with the versions indexed
and how well each is maintained; `get` returns the passages and code
examples that answer `query`, from an id or a name (the best match is used,
and the answer says which). `version=` pins one — the closest indexed
version answers when the exact one is not. `max_output=` (2,000–60,000
characters, default 15,000) and `save=` keep a long answer.

Without a key Context7 serves a low rate shared by every keyless caller.
For your own limit: `cloudagent secrets set CONTEXT7_API_KEY`, then
`cloudagent secrets sites CONTEXT7_API_KEY context7.com` (the value never
enters a sandbox), and `secrets: [CONTEXT7_API_KEY]` on the agent. The tool
reaches `context7.com` only (`network: [context7.com]` in its definition).

Outside a run, the same look-up is the `docs_read` server tool on
`/v1/messages` and `POST /v1/docs`, run by CloudAgent on its own Context7
organization ([Using the API](api-usage#server-tool-a-librarys-current-docs)).
There `library: "foldrun"` reads CloudAgent's own docs instead, free;
`cloudagent` offers it to the model on turns on this computer.

Web search and fetch, and a debate with another provider's model, are the
same outside a run: `POST /v1/search`, `POST /v1/fetch` and `POST
/v1/debate` on the gateway, no model needed, at the server tools' prices
([Using the API](api-usage#tool-routes-search-fetch-and-debate-without-a-model)).

Cloud code execution is the same idea for code: outside a run, the
`code_execution` server tool on `/v1/messages` and `POST /v1/code_execution` run a bash
command in a fresh CloudAgent sandbox with no network, charged at the compute
prices ([Using the API](api-usage#server-tool-anthropics-code-execution)). In
a run, an agent's own `code` grant is unchanged. `cloudagent` on this
computer offers `code_execution` to the model when web is in the cloud and the
organization has it (on for every organization unless the operator turned it off); `disallowedTools: [code_execution]` (or `[code]`) leaves it out.

### Video — `video`

```yaml
tools: [video]
compute: {vcpu: 2}
```

```
video action=new project=project/storage/video/launch
video action=compositions project=project/storage/video/launch
video action=still project=project/storage/video/launch frame=45
video action=render project=project/storage/video/launch props={"title":"Launch day"} codec=vp9
```

A project is a small Remotion app the agent writes: `new` starts one from
CloudAgent's template (one composition, 1920x1080 at 30 fps, Persian and
English text in Vazirmatn); `compositions` lists what it defines; `still`
renders one frame as a PNG — look at it before rendering the whole video;
`render` writes MP4 (`h264`, default, or `h265`), WebM (`vp8`, `vp9`), GIF
or ProRes, with `props=` as the composition's input, `frames=` for a range,
`scale=` and `concurrency=`. Output goes to `out/` in the project unless
`out=` names a file. The first call in a project installs its packages and
Remotion's browser; the tool's definition declares the Debian libraries the
browser needs and the sites it downloads from. Rendering is CPU-bound.
Use `compute.vcpu` to give the agent more cores when rendering needs them.

**Remotion's licence.** Remotion is source-available, not open source: free
for individuals and companies of up to three people; a company of four or
more needs a [Remotion Company License](https://www.remotion.pro/license).
The organization whose agents render is the licensee. CloudAgent runs the code, it
does not license Remotion to you.

## Reaching the web

One tool, `web`, and eight **actions** — `action=` picks one, and the other
arguments are that action's. Each has a fixed input and output, whoever
answers it:

| action | in → out | CloudAgent's own |
|---|---|---|
| `search` | a query → numbered titles, URLs, snippets | the organization's own engine (SearXNG) — free |
| `fetch` | a URL (or up to 20) → **the page itself**, not a summary | one plain HTTP request — tokens only |
| `browse` | a URL, and actions → what a person would see; JavaScript runs | the organization's browser pod |
| `crawl` | a site → its pages, one file each under `outputs/crawl/` | plain HTTP, same site, robots.txt honoured |
| `map` | a site → every URL on it | its sitemaps, else the links on its pages |
| `extract` | a page → JSON | selectors (`fields=`, `each=`), or the page's own JSON-LD and OpenGraph |
| `answer` | a question → an answer with its sources | the passages that answer it, quoted and ranked, with sources — no prose |
| `monitor` | a page or a question → what changed since the last call | lines added and removed, or new results; kept in `state/` |

None of CloudAgent's own has a second model in it. `answer` returns evidence for
the agent — which is already the model — to answer from; `extract` by
`schema=` or `prompt=`, which needs a model to read the page, needs a
provider.

Granting `web` grants **Read** with it: several actions write what they
found to a file and say so (a screenshot, a crawl, a page saved whole), and
an agent told to read a file it could not open was refused. `disallowedTools:
[Read]` takes it away again. A provider that times out or answers busy (429,
5xx) is asked twice more, about 2 s and 6 s apart, before the action reports
it unreachable — a fan-out of many agents asking one provider at once is the
usual cause.

```yaml
tools: [web]
web:
  actions: [search, fetch, crawl]   # what it may do — all eight when absent
  fetch: jina                       # who does each; absent is CloudAgent's own
  crawl: firecrawl
```

| action | providers |
|---|---|
| `search` | brave, exa, tavily, parallel, you, jina, firecrawl, perplexity, linkup, serper, serpapi, dataforseo — and model providers' own (anthropic, zai, …) |
| `fetch` | jina, firecrawl, exa, tavily, parallel, zyte, scrapingbee |
| `browse` | browserbase, steel, hyperbrowser, browserless, brightdata, zenrows, cdp |
| `crawl` | firecrawl, tavily |
| `map` | firecrawl, tavily |
| `extract` | firecrawl, zyte, hyperbrowser |
| `answer` | exa, linkup, tavily, parallel, perplexity, you |
| `monitor` | parallel (a question), firecrawl (a page) |

A provider named for an action it cannot do is an **error in `cloudagent check`**
and at deploy, naming the providers that can — never a quiet fall back to
ours, which would bill and behave differently from what the file says. Its key
is the vault name in the provider's own section below (`FIRECRAWL_API_KEY`, …)
or your own with `{name: firecrawl, key: ${MY_KEY}}`; it rides the egress
proxy to that provider's host alone.

`browse` has a second level: the actions and modes inside a page. A browser
reached over the DevTools protocol is driven by our code, so it takes every
action — only Bright Data's has no second `tab` (its docs). Files cross by
their bytes: an upload is built inside the page, and a download the vendor's
machine saved is fetched again by its address, from the page and then from
here with its cookies — so a download that only a form's POST produces, or a
one-time link, may not come back from a vendor's browser.

Every adapter records the vendor page it was built from and the day it was
last matched to it; a test fails when that is more than 90 days old. The
adapters for crawl, map, extract, answer and monitor were built from their
vendors' docs on 2026-09-29 and have not yet been called with a live key.

Nothing searches the live web. `search` queries an **index** — somebody's
stored copy of the web, made earlier. `fetch` and `browse` are the only two
that touch a live page. Search finds; the other two read.

Start with `fetch`. It is one HTTP request, roughly fifty times cheaper than
`browse`, and it is enough for anything the server sends whole —
documentation, JSON, RSS, most articles.

**When the plain request does not give the page**, because the site sent a bot
check, did not answer, or needs JavaScript, an agent's `fetch` tries the other
ways by itself, one at a time, and stops at the first real page:

1. CloudAgent's own browser, which waits up to about 15 seconds for an automatic
   check to finish;
2. the same browser with a window (`headless: false`), after a check that did
   not finish, an error page or an empty page. Some sites only render with one;
3. the site's own public RSS, Atom or JSON feed. The result says that it is
   the feed and not the page.

The result says which way worked and what was tried. The next pages of the
same site in the same step start with the way that worked. A page that refuses access
outright goes straight to the feed. `fetch` does not do this for a page that
is not there (404, 410), an address that is not public, a site your
[`network:`](network) does not allow, a call with `headers`, or modes `raw`
and `meta`. It opens a browser only when `actions:` allows `browse`.
It is a plain read in CloudAgent's own browser: your `web.browse` cookies, saved
state, identity and browser provider are not used. Each one
counts toward `limits: {web.browse: …}` and uses the run's compute, like any
browse. A `selector` is not applied to a page read this way. When nothing
works, the message lists what was tried and what is left. To keep to the one
plain request, set `web: {fetch: plain}`.

When a site refuses the read, `browse`, and `fetch` with nothing left to try,
fail and say why: a bot check or block page we recognise, a timeout, or no answer. Not every such page
is recognised, for example one in another language. Any other page with an
error status, such as your own 500 page, is returned with its status named. The message also says what
to try next, such as the site's public RSS or Atom feed. The same call again
gets the same answer. `fetch` in modes `raw` and `meta` still shows what the
server sent.

`fetch` returns the page at the fidelity you ask for — `markdown` (the
default), `text`, `html`, `meta`, `links`, or `raw` for the bytes untouched.
It is deliberately not Anthropic's built-in `WebFetch`, which fetches a page
and then hands it to a small model, so what reaches your agent is that
model's answer *about* the page. Ours returns the page, lands on the run
record with every other call, and works whichever model is driving.

### One page, a list, or a whole site

`web action=fetch` reads **one URL per call**. That is not a limitation to work
around — it is what makes it cheap and what makes a run legible, because every
page read is its own line on the record. Scale comes from the flow, not from
the tool:

| you want | use |
|---|---|
| one page | `web action=fetch url=…` |
| a list of pages | an agent in a flow with **`each:`** — it runs once per URL, in parallel |
| a whole site | `web action=map` (every URL) or `web action=crawl` (page by page) over plain HTTP; `web action=browse mode=map` / `mode=crawl` when the site needs JavaScript |

**How much of a page comes back.** Each page is cut at 8,000 characters, with a
closing line saying how many more there were. A page an agent has read stays in
its conversation and is sent to the model again on every turn after, so a whole
article read for one fact is paid for many times over. `max_output=` sets the
cut per page, from 200 to 20,000. `save=` writes every character to a file the
agent can read in parts.

So a search that returns twenty links becomes twenty reads by adding one line
to the flow, not by passing twenty URLs to one call:

```markdown
1. [[researcher]] — Find pages about the topic you are given.
2. [[reader]] — Read this page and pull out what matters.
   each: lines
   max: 20
```

A hundred sites is the same shape one level up: a flow fanning out, each agent
mapping or crawling one site. Not one enormous call.

Where a result is written to a file — `fetch --save`, `extract --save`,
`crawl --out` — the path must stay inside the agent directory. `../`, an
absolute path elsewhere or a symlink out is refused before any request, so a
bad path costs no fetch.

### What else the browser does

Reading a page is the smallest thing `web action=browse` does. It is a real browser,
so it can also **act**: click, fill a form, press keys, pick from a dropdown,
scroll, go back and forward, follow a link, enter an iframe or a popup tab,
open and close tabs, paste HTML into a rich editor, hand a file to a file
picker, save a download, type and click and swipe with no selector at all,
set a cookie or a storage key, stub the server (`mock`), and go offline. It
can sign in from a credential secret the model never sees (`login`), move a
single-page app to another route without a reload (`pushstate`), call a tool
the page itself offers (`webmcp`), and move the pointer the way a person does
(`"human": true`). Those go in an `actions` list that runs in order before
the page is read.

Some entries in `actions` do nothing to the page. `expect` is a **claim** — the element is there,
reads this, the URL contains that — and a wrong one fails the call. `if`
**branches** on the same claim ("dismiss the banner if it is there"). `get`
and `eval` ask a **question** whose answer comes back as data. Those three
are what turn a list of clicks into something a flow can trust.

Around that it carries what a real browser carries: a named `session` so a
login done once holds for the rest of the run, `state` so it holds for the
next run too, `cookies` from a secret for sites that sign in without a
password, seven engines (`browser=chrome` — the cloud default — `| chromium |
firefox | safari | lightpanda | obscura | edge`; Lightpanda and Obscura are light browsers of
their own, and what each can do is the table under [Engines](#engines)),
phone emulation, `block` to drop images and trackers on heavy pages, `proxy` and
`auth` and `headers` from secrets, `capture` to save the JSON a page fetches
for itself, and `video`, `trace` or `har` when you need to see what happened.

Its twenty `mode` values fall into five groups — **read** the page (`text`,
`markdown`, `html`, `aria`), take **what it carries** (`meta`, `table`,
`network`, `capture`, `links`), keep a **file** (`screenshot`, `pdf`), walk
the **site** (`map`, `crawl`), or **ask it a question** (`console`, `vitals`,
`a11y`, `diff`, `feed`, `webmcp`, `react`). Every argument, action and mode is listed under
[The browser, in full](#the-browser-in-full).

Beside `mode` (what comes back) and `actions` (what is done first) the tool
has three more layers, each a different kind of thing: **claims** (`expect`,
and the `expect` and `if` entries — a statement about the page that fails the
call when wrong), **identity** (`identity=`, a name for who the browser is),
and **state** (`state=`, a login that outlives the run). Those are under
[Claims, identity and state](#claims-identity-and-state).

Whatever the job, a page's own failures come back with it — an uncaught error,
a script the server refused, a request that never landed — one line each on the
run log. An empty page arrives with its reason.

### Which language the tools work in

None of the actions hardcodes a country. `web action=search` asks the engine in the
agent's `language:` — and for its region when the tag carries one, as
`en-AU` or `pt-BR` — `web action=browse` reports it as the page's locale, and
`web action=fetch` sends it as `Accept-Language`. The value cascades from the agent
to its project to the organization, and is English when nobody set it; see
[`language:`](agents#language--the-language-this-agent-works-in). A
country the tag does not carry comes from
[`region:`](agents#region--the-country-this-agent-works-for) — `language: en`
with `region: au` searches as `en` for Australia. One call can differ:
`web action=search … language=de region=at`, `web action=browse … locale=de-DE`.

### Two kinds of search company

Every "search API for AI" is one of two businesses, and the difference decides
what you can buy, what it costs, and what can break it.

**1. They crawl the web and sell access to their own copy.**

A bot visits *websites* — millions of them — stores what it finds, and builds
an index. Your query is answered from **their copy**, not from Google. Google
is not a party to it and cannot block it; the only people who can refuse a
crawler are site owners, through `robots.txt`.

| who | index | ~$/1,000 | free tier |
|---|---|---|---|
| Google | ~400B+ pages | not for sale — Custom Search JSON API retires 1 Jan 2027 | — |
| Bing | ~100–200B | not for sale — public API shut 11 Aug 2025 | — |
| **Brave** | ~40B pages, ~100M refreshed a day | **$5–9** | 2,000/month |
| **Exa** | its own **semantic** index — by meaning, not keywords | **$7** | $20 signup + ~$10/month |
| **Parallel** | its own closed index | **$1** (Turbo) | **$5/month ≈ 5,000 searches** |
| Perplexity | its own crawler, sold as an answer | $5–14 | — |
| Tavily | own crawler **plus** bought-in feeds | ~$7–10 | 1,000/month |
| You.com | its own index and cache *(self-reported)* | per call | yes |
| Mojeek | ~8B, fully in-house | cheap | yes |

**2. They scrape Google's results page and sell you what it said.**

No index of their own. Your query goes to `google.com`, their bot reads that
results page, and you get the ten links back as JSON.

| who | ~$/1,000 |
|---|---|
| Serper | ~$1 |
| DataForSEO | ~$1–3 |
| SerpAPI | dearer, same idea |
| Bright Data | volume pricing |

**These are not Google partners.** There is no Google SERP partner programme —
the only official Google search APIs are the Custom Search JSON API (limited,
retiring) and Search Console, which returns your own site's data and nobody
else's. Tier two scrapes Google against its Terms of Service, and the proof is
in what the money buys: thousands of rotating residential IP addresses, captcha
solving and constant selector repair. **A partner would need none of that.**

So the two kinds fail in completely different ways. A crawler can go stale.
A scraper can get blocked — and the blocking is not a bug to fix, it is the
other side pushing back.

Which to use is not a matter of quality:

- **Where does our page rank on Google?** Only Google knows Google's ranking,
  so that answer can only come from tier two. It is why rank-desk uses
  DataForSEO.
- **Find me good pages about X?** Tier one. You want good sources, not
  Google's exact ordering, and a licensed index is never refused.

One more thing the marketing blurs: **searching is almost never live.** Tier
one answers from a stored copy made hours or months ago. "Real-time" usually
means a fresh index plus a live fetch of the top few results. Only `web action=fetch`
and `web action=browse` touch a page as it is right now.

### Searching somewhere else

`search` is the only action whose *index* you can buy from
someone else, and what you are buying is **an index we cannot crawl** — not
a faster endpoint. Name who answers and the tool the model sees does not
change: same name, same arguments, same shape back.

The call's options hold whoever answers. `count` trims to at most that
many. `site=` is checked on what comes back, so a result from another
domain is never shown, even from an API with no domain filter of its own
(Brave also gets `site:` in the query; Parallel is asked for 20 so enough
are left after the check). `site=` is a domain: `https://www.Example.com/`
is read as `example.com`, its subdomains included, and one with a path
(`example.com/blog`) is refused. `time_range=` goes to every API
that can filter by date; Parallel, Jina and DataForSEO cannot, and a call
that asks them for one is refused with that reason rather than answered
for every date. `engines=`, `categories=` and `page=` are the organization's
own engine's, and an API agent that passes them is told so.

```yaml
---
name: researcher
tools: [web]
web:
  search: exa              # short form — the key is EXA_API_KEY in the vault
---
```

```yaml
web:
  search:                  # long form — your own vault name
    name: exa
    key: ${MY_EXA_KEY}
```

The long form is the same two spellings `provider:` takes, and `key:` is a
reference, never a value: a credential written into the file is refused.

Two kinds of name, and they run in different places:

| `web.search:` | kind | whose index | where it runs |
|---|---|---|---|
| *unset* | ours | the organization's own engine | in the run's sandbox |
| `brave` | search API, your key | Brave — ~40B pages, ~100M refreshed a day; the index Claude searches | **our tool, in the sandbox** |
| `exa` | search API, your key | Exa — its own semantic index, by meaning | our tool |
| `parallel` | search API, your key | Parallel — its own closed index; $1 / 1k, 5,000 a month free | our tool |
| `tavily` | search API, your key | Tavily — own crawler plus bought-in feeds | our tool |
| `you` | search API, your key | You.com — its own index and cache *(self-reported)* | our tool |
| `jina` | search API, your key | Jina — each result arrives with its page already read | our tool |
| `firecrawl` | search API, your key | Firecrawl — open-source core | our tool |
| `perplexity` | search API, your key | Perplexity's own crawl — its Search API returns results, not an answer | our tool |
| `linkup` | search API, your key | Linkup — agent-shaped, each result with its content | our tool |
| `serper` | **SERP scraper**, your key | Google's results page, read for you — ~$1 / 1k | our tool |
| `serpapi` | SERP scraper, your key | Google's results page — the dearest, 80+ engines | our tool |
| `dataforseo` | SERP scraper, your key | Google's results page — $0.60 / 1k; what rank-desk uses | our tool |
| `anthropic` | model provider | Brave, licensed | **Anthropic's servers** — `web_search_20250305` |
| `zai` | model provider | Zhipu's own, China-weighted | z.ai's endpoint, the *same* server tool |
| `openrouter` | model provider | native where the model has one, Exa otherwise | OpenRouter, as a plugin |
| `openai` | model provider | Bing plus OpenAI's own crawl | OpenAI, Responses-shaped |
| `kimi` | model provider | Moonshot's own, China-weighted | Moonshot, `$web_search` |
| `deepseek` | — | **none.** `check` refuses the word | — |
| `bing` · `google` | — | **not for sale.** Bing's API retired 11 Aug 2025; Google's retires Jan 2027 — both survive only as grounding inside their own models. `check` says so | — |
| `apify` | — | a marketplace, not an endpoint — reach an actor as an http tool file | — |

The difference in the last column is the one to hold. A **search API** is
called by our own tool from the run's sandbox: the call is on the run record
with its query, it rides the egress proxy, and it works whichever model is
driving. A **model provider's** search runs on that provider's machines,
inside its own tool loop — cheaper to set up, but off the record and only
while that provider is the one answering.

Every search API's own response shape is mapped in the tool to the one the
model already knows:

| API | its results live at | one result is | mapped to |
|---|---|---|---|
| Brave | `web.results[]` | `title, url, description, extra_snippets[]` | title · url · snippet |
| Exa | `results[]` | `title, url, highlights[], summary, publishedDate` | title · url · snippet · date |
| Parallel | `results[]` | `title, url, excerpts[], publish_date` | title · url · snippet · date |
| Tavily | `results[]` | `title, url, content, score, published_date` | title · url · snippet · date |
| You.com | `results.web[]` | `title, url, description, snippets[], page_age` | title · url · snippet · date |
| Jina | `data[]` | `title, url, description, content, publishedTime` | title · url · snippet · date |
| Firecrawl | `data.web[]` | `title, url, description` | title · url · snippet |
| Perplexity | `results[]` | `title, url, snippet, date, last_updated` | title · url · snippet · date |
| Linkup | `results[]` | `name, url, content, publishedAt, type` | title · url · snippet · date |
| Serper | `organic[]` | `title, link, snippet, date, position` | title · url · snippet · date |
| SerpApi | `organic_results[]` | `title, link, snippet, date, position` | title · url · snippet · date |
| DataForSEO | `tasks[0].result[0].items[]` where `type: organic` | `title, url, description, rank_group` | title · url · snippet |

Each was read from its vendor's own reference on 2026-09-16, and Jina was
called live: `s.jina.ai` refuses without a key, `r.jina.ai` does not.

**The keys.** Store each once, under the name the API expects —
`cloudagent secrets set EXA_API_KEY` — and the runtime declares it for every
agent that names that API; nobody writes it twice. The vault names:
`BRAVE_SEARCH_API_KEY`, `EXA_API_KEY`, `PARALLEL_API_KEY`, `TAVILY_API_KEY`,
`YOU_API_KEY`, `JINA_API_KEY`, `FIRECRAWL_API_KEY`, `PERPLEXITY_API_KEY`,
`LINKUP_API_KEY`, `SERPER_API_KEY`, `SERPAPI_API_KEY`. The key goes through
the egress proxy and is filled in for that API's host and no other — in a
header, or in the URL for SerpApi, whose key is a query parameter; it is
never in the sandbox. DataForSEO speaks HTTP basic auth, so its entry holds
the encoded pair: `printf 'LOGIN:PASSWORD' | base64`, stored as
`DATAFORSEO_AUTH_BASIC`.

The SERP scrapers are the one kind to reach for when the question is about
Google itself — where a page ranks, what the SERP shows. For finding good
pages, an index is the better buy and is never refused.

That last row of the table is the one worth reading twice. DeepSeek's
endpoint is Anthropic-shaped, so every shape check passes, and there is
still no search behind it. Speaking a wire is not the same as running a
tool on it — which is why `check` refuses it offline rather than letting a
desk search nothing for a month.

### Fetching through someone else

`web action=fetch` is ours by default — free, a plain HTTP request first, on the record —
and that is enough for most of the web. A fetch API is for the pages ours
cannot read: one that refuses a plain request, or twenty that would be slow
one at a time. Same switch, same two spellings:

```yaml
web:
  fetch: jina              # or firecrawl, exa, tavily, parallel, zyte, scrapingbee
```

| `web.fetch:` | tier | what it gives back | per call | key |
|---|---|---|---|---|
| *unset* | ours | the page, at the fidelity asked; when a plain request does not give it, the browser and then the site's feed | 1, or up to 20 with `urls=` | — |
| `plain` | ours | the page, by one plain request and nothing after it | 1, or up to 20 with `urls=` | — |
| `jina` | reader | clean markdown, text or html | 1 | **optional** — 20 a minute without one |
| `firecrawl` | reader | main-content markdown or html, boilerplate stripped | 1 | `FIRECRAWL_API_KEY` |
| `exa` | extract | text, fetched fresh; Exa's cached copy when the live fetch fails | up to 100 | `EXA_API_KEY` |
| `tavily` | extract | markdown or text, failures listed beside successes | up to 20 | `TAVILY_API_KEY` |
| `parallel` | extract | full-page markdown; handles JavaScript pages and PDFs | up to 20 | `PARALLEL_API_KEY` |
| `zyte` | **unblocker** | the page rendered in a real browser behind a proxy pool; pays per success | 1 | `ZYTE_API_KEY_BASIC` |
| `scrapingbee` | **unblocker** | the page rendered in a real browser (`render_js`) behind a proxy pool; credits per call | 1 | `SCRAPINGBEE_API_KEY` |
| `anthropic` | ours | accepted, and answered by CloudAgent's own fetch: Claude Code's `WebFetch` it used to hand over to fails its domain check behind the egress proxy | 1, or up to 20 with `urls=` | — |

A provider answers `markdown`, `text` and `html`. The modes only a raw read
can answer — `meta`, `links`, `raw` — are always read directly, and the tool
says so rather than quietly switching.

Two of these need a word. **Zyte** authenticates with HTTP basic auth, and
the egress proxy fills a placeholder verbatim, so its vault entry holds the
encoded form: `printf 'KEY:' | base64`, stored as `ZYTE_API_KEY_BASIC`.
**Exa** serves a fetch from its own index by default; a fetch is expected to
be live, so the tool asks for the page as it is now (`maxAgeHours: 0`). When that
live fetch fails, Exa answers with its latest cached copy, whatever its age.

What each hands back, and what the tool turns it into:

| API | shape | the tool reads |
|---|---|---|
| Jina Reader | `data.{title, url, content, publishedTime, warning}` | `content`, in the format asked |
| Firecrawl | `data.{markdown \| html, metadata.{url, statusCode}}` | the format asked |
| Exa Contents | `results[].{url, title, text}` + `statuses[].{status, source}` | `text`; `source` noted |
| Tavily Extract | `results[].{url, raw_content}` + `failed_results[].{url, error}` | both arrays, always |
| Parallel Extract | `results[].{url, title, full_content, excerpts[]}` + `errors[].{url, error_type}` | `full_content`, else the excerpts |
| Zyte | `browserHtml` (or base64 `httpResponseBody`), `url`, `statusCode` | html, converted here |

One cost worth stating plainly for both switches: a *model provider's*
search or fetch runs on **their** servers, off the run record and outside
the egress proxy. A *search or fetch API* does not — it is called by our own
tool, from the sandbox, with your key filled in at the boundary. Prefer the
second whenever the same index is available both ways.

The one to know is `web action=browse`: a real headless browser that opens a page,
renders its JavaScript, and can then click, fill, press keys, select, scroll,
screenshot, print to PDF, paste HTML into a rich editor, hand a file to a
file picker, save a download, enter an iframe or a popup tab, and pull
structured rows out — all from one `actions` list. Cloud calls use Google Chrome stable by default.
`browser: firefox` or `browser: webkit` (Safari's engine) render a page the
way those do, and `device: "iPhone 15"` serves the mobile layout. `block:
"image,font,media"` makes a heavy page render in a fraction of the time, and
`capture: "**/api/*"` saves the JSON the page fetched for itself instead of
parsing what it drew. `headers` sends extra request headers — a `${NAME}` in
a value is read from that secret inside the run, the http tools' own
convention — and `auth` and `proxy` name secrets for HTTP basic auth and a
proxy. `video: true` records the pages as `.webm`; `trace: true` saves a
action-by-action replay for trace.playwright.dev, which is what to ask for when a
selector fails. `mode: markdown` is the read to reach for when the
structure matters — headings, lists, tables and every link's target kept,
navigation and footer dropped, at a fraction of what the HTML costs;
`mode: meta` is the head as an SEO desk reads it (title, description,
canonical, og, hreflang, every JSON-LD block, the heading outline, images
without alt); `mode: table` is every table as rows; `mode: network` is the
page's own status, redirect chain and headers, then every request it
made — the link check, and how to find the endpoint a `capture` should
ask for. `mode: aria` reads the accessibility
tree — often the cleanest read of a complex app — with a number on every
element, so the next call acts on `"@e4"` instead of a guessed selector. `mode: map` lists every URL on a site
(sitemap plus links, same host); `mode: crawl` reads the site page by page
into `outputs/crawl/` with an index, robots.txt honoured, three tabs at a
time, resuming from where it stopped when called again. A hundred sites is
a flow fanning out one agent per site, not one call — parallelism is the
flow's job, and each agent gets its own browser.

An `extract` action is the way to read a directory. One row per match, each
field a selector inside it, `@attr` for an attribute; the rows are the
output and the whole set lands in `outputs/extracted.json` uncapped:

```text
web(action="browse", url="https://example.com/directory", block="image,font",
        actions='[{"extract": ".listing",
                   "fields": {"name": "h3", "phone": ".tel", "url": "a@href"}}]')
```

For a site that signs in without a password
(magic link, Google), copy the session cookies once from a signed-in browser
(DevTools → Application → Cookies), store the Cookie header line as a
secret, declare the secret on the agent and pass its **name** as `cookies`:

```sh
cloudagent secrets set MEDIUM_COOKIES        # paste: sid=…; uid=…
```

```yaml
tools: [web]
secrets: [MEDIUM_COOKIES]
```

```text
web(action="browse", url="https://medium.com/new-story", cookies="MEDIUM_COOKIES",
        wait_for="[data-testid=editorTitleParagraph]",
        actions='[{"fill": "[data-testid=editorTitleParagraph]", "text": "Title"},
                  {"paste": "[data-testid=editorParagraphText]", "file": "outputs/article.html"},
                  {"wait": 5000}]')
```

The cookie value is read from the secret's environment variable inside the
run and appears nowhere in arguments, output or the run record; the last
stderr line is the page's final URL, which is how a caller learns the id of
the draft a save just created. That promise is why `js` — an expression
evaluated in the page, for the case a selector map cannot express — refuses
to run in the same call as `cookies`, or in a session those cookies seeded:
`document.cookie` is one expression away. A site that answers with a bot
check or a block page we recognise fails the call, in any engine, and the last
line says why. Many checks finish by themselves, so `browse` first waits, up
to about 15 seconds and within the call's time. No step and no `js` runs on a check page. In a live session `wait` steps still
run, so a person can finish it.
One we do not recognise comes back as the page. CloudAgent does not try to get round it. Modes that report on the page or
the server, such as `network` and `meta`, still answer.

**Captcha, on your own organization.** `captcha: "CAPSOLVER_KEY"` names a secret
holding your solver's API key (`captcha_solver` picks `capsolver`, the
default, `2captcha` or `anticaptcha` — the three speak one protocol). With
it, a reCAPTCHA v2, hCaptcha or Turnstile widget on the page is read for
its site key, sent to the solver with the page URL, and the token that
comes back is written into the widget's response field and handed to its
callback — what the widget would have done. The form is not submitted: the
next action does that, as for a person. One stderr line per solve — type,
solver, seconds — and a site key is solved once per page, so a re-check
after an action does not bill twice. The platform ships no solver and
pays for none; a solve is a call from the sandbox to your vendor on your
key. Not covered, and said so rather than implied: reCAPTCHA v3 (no
widget, the site scores the session), Cloudflare's full-page managed
challenge, Arkose, GeeTest — these are not solved. Tested
against a stand-in solver and stand-in widgets in real Chromium, not yet
against a real solver organization.

### Browsing somewhere else

`web action=browse` renders in the organization's own browser pod. Name a vendor and the
same tool — every mode, every action — connects over CDP to a browser on
their machines instead. For the pages that refuse ours: a residential pool,
built-in unblocking, a different reputation.

```yaml
web:
  browse: browserbase      # or steel, hyperbrowser, browserless, brightdata, zenrows
```

| `web.browse:` | what it is | key |
|---|---|---|
| *unset* | the organization's own pod, whichever engine the block or the call asks for | — |
| `browserbase` | hosted Chromium with stealth; a session is opened for the call | `BROWSERBASE_API_KEY` |
| `steel` | hosted Chromium, open-source core; a session per call | `STEEL_API_KEY` |
| `hyperbrowser` | hosted Chromium with built-in unblocking; a session per call | `HYPERBROWSER_API_KEY` |
| `browserless` | hosted Chrome, one websocket with the token | `BROWSERLESS_TOKEN` |
| `brightdata` | Chromium behind a residential proxy pool, port 9222 — for the sites that refuse everything else | `BRIGHTDATA_BROWSER_AUTH` — the zone's whole `user:pass` |
| `zenrows` | hosted Chromium with residential IPs and fingerprinting, one websocket with the key | `ZENROWS_API_KEY` |

**Our own browser, and the browser on this computer.** Unset means the
organization's own cloud browser; `cloudagent` — or `cloudagent`, the same
platform's other brand — names it explicitly, and takes no key. From a laptop
client (cloudagent or Claude Code), `local` drives the browser on *this computer*:
`window: new` (the default) opens a fresh window signed into nothing, and
`window: current` drives the person's own open, signed-in Chrome — their
opt-in, enforced by the client, never the model's own choice, so a page it
reads cannot act with their live sign-ins. `local` runs only on the client; an
agent or flow runs on the server and refuses it (`cloudagent check` errors), so
use `cloudagent` or a vendor there. `headless: false` gives `cloudagent` and
`local` + `new` a visible window the same way. In the long form the key is
`provider:` (or the older `via:`); the editor offers every value above.

Two things differ from the search and fetch switches. **The key is in the
sandbox**, not at the proxy: CDP is a websocket, which the egress proxy does
not carry, so the wrapper holds the real value the way it already holds a
cookie secret, and opens the vendor's session itself. And **`proxy=` and
`block=` do not reach a vendor's browser** — those are launch options, and
the vendor launched it; ask the vendor's session for them instead, below.
The tool says so on the run log when both are present.

**What the vendor's session is asked for — `vendor_session:`.** The vendor's own
options, under one set of names, each mapped onto that vendor's fields as its
docs name them (read 2026-09-29). It was called `session:` until 2026-10-01,
which a call's `session=` — a named saved login, a different thing — also is;
`session:` is still read, and `cloudagent check` and the deploy warn with the
new name. A file that writes both is refused.

```yaml
web:
  browse:
    provider: browserbase
    vendor_session:
      proxy: { country: AU, city: Sydney }   # true · { country, state, city } · { own: MY_PROXY_SECRET }
      captcha: true                          # the vendor solves them
      stealth: true
      region: ap-southeast-1
      timeout: 30m
      keep: client-portal                    # a saved login, reused run to run
      record: false
      block: [ads]                           # ads · trackers · cookies (banners)
      options: { browserSettings: { viewport: { width: 1440, height: 900 } } }   # the vendor's own fields, as written
```

| `vendor_session:` | browserbase | steel | hyperbrowser | browserless | brightdata | zenrows |
|---|---|---|---|---|---|---|
| `proxy: true` | `proxies` | `useProxy` | `useProxy` | `proxy=residential` | always on | always on |
| `proxy.country` · `state` · `city` | ✓ ✓ ✓ | ✓ ✓ ✓ (country required) | ✓ ✓ ✓ | ✓ — ✓ | ✓ — — (user name) | ✓ — — |
| `proxy.own` | `external` | `proxyUrl` | `proxyServer` (Enterprise) | `externalProxyServer` (paid) | — | — |
| `captcha` | `solveCaptchas` (on by default) | `solveCaptcha` | `solveCaptchas` | `solveCaptchas` | `Captcha.setAutoSolve` | — |
| `stealth` | `verified` (Scale) | `stealth` (verified accounts) | `useStealth` | the `/stealth` route | built in | built in |
| `region` | us-west-2 · us-east-1 · eu-central-1 · ap-southeast-1 | us-east · us-west · us-central · eu-west · eu-central · ap-northeast · ap-southeast · sa-east | us · us-central · us-west · us-east · asia-south · europe-west | sfo · lon · ams | — | — |
| `timeout` | 60s–6h | 15s–24h | 1m–24h | the connection's, up to 60m | — (5 min idle, 60 max) | 1m–15m |
| `keep` | a context | a profile | a profile | — | — | — |
| `record` | `recordSession` (on by default) | `recording` (on by default) | `enableWebRecording` | — | — | — |
| `block` | ads | ads | ads · trackers · cookies | ads | ads · cookies | — |
| `options` | into the request | into the request | into the request | query parameters | — | query parameters |

A setting the vendor has no option for fails `cloudagent check`, naming the
vendors that do — the same rule as an action. `keep` stores the vendor's
context or profile id in the project's `state/web-browse/`, so the next run
signs in as the last one left off; it uses the vendor's own browser context
as it stands, so `user_agent`, `device`, `locale`, `timezone` and
`identities` beside it are refused. ZenRows' browser refuses a changed user
agent or device, so those are refused with it. A Steel session is released,
and a Hyperbrowser one stopped, when the call ends — a Steel session left
alone runs, and bills, to its timeout.

A vendor that cannot be reached is not fatal: the tool says which one
refused and renders in the agent's sandbox, as it does when the organization pod is away.
Browserless is SSPL-licensed — its cloud is a plain vendor, but the free
self-hosted path is out for a paid service. Apify is not on this list: it is
an actor marketplace, not a browser endpoint.

### The browser, in full

The gallery tool gives a `browse` call a 300 s budget by default. Explicit
waits can run longer, and crawls and maps have their own limits. A browser
crash ends the call with `outcome_unknown` if an action may have happened.
Check the page before repeating it. Steps that can browse get at least
`runner.memory_browse` (2 GiB by default), subject to explicit memory
requests and [operator limits](environment#operator-settings).

Every argument, action and mode the gallery `web action=browse` takes. The first seven
arguments are the original ones, so a call that passed only `url` behaves
exactly as it always did.

**Arguments**

| argument | what |
|---|---|
| `url` | the page to open — the one required argument |
| `wait_for` | a CSS selector to wait for before reading or acting |
| `mode` | how to read the page — the modes below (default `text`) |
| `actions` | a JSON array of actions — the ones below |
| `session` | a name; cookies and logins persist across calls in the run |
| `cookies` | the NAME of a secret holding a site's sign-in cookies |
| `cookie_domain` | the domain those cookies belong to |
| `browser` | `chrome` (Google Chrome stable, the cloud default), `chromium` (the open-source build), `firefox`, `safari` (WebKit; `webkit` also works), `lightpanda` (runs the JavaScript, never draws) `obscura` (as light, draws, cannot intercept requests) or `edge` (Microsoft Edge, only where it is installed: not in the cloud). What each cannot do is under [Engines](#engines); a call that asks for it is refused by name |
| `engine` | the same setting, under the name the `web.browse:` block uses; either on a call, both only if they agree |
| `device` | a device to emulate by Playwright name: `"iPhone 15"`, `"Pixel 7"` |
| `block` | resource types and host globs not to load: `"image,font,*.doubleclick.net"` |
| `capture` | a URL glob; every matching response is saved under `outputs/captures/` |
| `js` | an expression evaluated in the page; refused with `cookies` |
| `geolocation` | `"lat,lng"` the page will see |
| `permissions` | permissions granted up front: `geolocation`, `notifications`, `clipboard-read`, `camera`, `microphone` |
| `locale` | `en-AU` |
| `timezone` | `Australia/Sydney` |
| `headers` | a JSON object of request headers; a `${NAME}` in a value is read from that secret; `cookie` is refused |
| `user_agent` | an explicit user-agent, beating the engine's and the device's |
| `auth` | the NAME of a secret holding `user:pass` for HTTP basic auth |
| `captcha` | the NAME of a secret holding your captcha solver's API key; off by default; passes reCAPTCHA v2 / hCaptcha / Turnstile widgets, the next action submits |
| `captcha_solver` | `capsolver` (default), `2captcha` or `anticaptcha` |
| `proxy` | the NAME of a secret holding a proxy URL, `http://user:pass@host:port` — every engine honours it for plain and TLS pages, and a missing secret is refused by name. Chromium also sends its own start-up traffic through it — a time check, an update check, an organizations ping, ~10 small requests per launch — which a metered proxy will bill; Firefox and WebKit do not |
| `video` | `"true"` or a `.webm` path — records every tab |
| `trace` | `"true"` or a `.zip` path — a Playwright trace for trace.playwright.dev |
| `dialogs` | `accept` or `dismiss` (default) for alert, confirm and prompt |
| `dialog_text` | what to answer a `prompt()` with, when accepting |
| `color_scheme` | `light` or `dark` |
| `environment` | a JSON object: screen, touch, preferences, speed, clock, sensors, a test camera and more, for this call — [the environment a page is tested in](#the-environment-a-page-is-tested-in) |
| `limit` | `map` and `crawl`: the most pages (500 and 50 by default, up to 5000) |
| `interactive` | with `mode=aria`: `true` lists only the numbered things you can act on, one per line |
| `expect` | a JSON array of claims checked after the actions, each the shape of an `expect` action; every one is reported, any failure fails the call |
| `routes` | a JSON array of `mock` actions in place before the first request |
| `identity` | a name from the agent's `web: {browse: identities:}` map — engine, device, locale, timezone, user agent, proxy, headers, cookies, environment as one word |
| `state` | a name; the login (cookies and localStorage) is loaded from `project/state/browser/<name>.json` first and saved back at the end — across runs. Refused with `cookies` or `storage` from a secret |
| `har` | `"true"` or a `.har` path — every request and response with bodies, as an HTTP Archive |
| `live` | `"true"` keeps the page open for the agent's next call; `"end"` closes it |
| `within` | with `mode=aria` or an annotated screenshot: a selector for the part of the page to number; its numbers are found in it again |
| `depth` | with `mode=aria`: how many levels of the tree, 1–50 |
| `compact` | with `mode=aria`: `true` drops empty containers — a generic or group with no name and no text |
| `delta` | with `mode=aria`: `true` returns only what changed since the last snapshot of the same page in this session, or one line saying nothing did |
| `annotate` | with `mode=screenshot`: `true` draws a box and its number on every element that can be acted on, and lists them — the numbers are `"@e4"` |
| `visual` | with `mode=diff`: `true` compares pixels, not words — what share changed, where, and `outputs/diff.png` with the changes in red |
| `init` | project paths of scripts run in every page before its own |
| `allowed_domains` | the only domains the browser may reach — pages, scripts, fetches, sockets. From the block, a call may narrow it, never widen it |
| `boundaries` | `true` wraps the page's words in markers with a fresh nonce |
| `webgpu` | `true` gives the page WebGPU, on a software GPU where there is none |
| `extensions` | project paths of unpacked Chrome extensions; the browser then runs in the agent's sandbox, in Chromium |
| `ignore_https_errors` | `true` opens a page whose certificate does not check out |
| `cpu_profile` | a `.cpuprofile` path — where the page's JavaScript spent its time, for DevTools |
| `state_key` | the NAME of a secret whose value encrypts the `state` login at rest (AES-256-GCM) |
| `max_output` | return at most this many characters, 200 to 18,000 — never more than the tool's own cap. `fetch` takes it too, per page: 200 to 20,000, default 8,000 |
| `against` | with `mode=diff`: another page's URL to compare this one with now — staging and production, a page and its translation — as markdown, or pixels with `visual=true` |

**Modes** — `text` (default), `markdown`, `html`, `aria` read the page;
`meta`, `table`, `network`, `capture`, `links` take what it carries;
`screenshot`, `pdf` keep a file; `map`, `crawl` walk the site. The seven
that ask a question:

| mode | what comes back |
|---|---|
| `console` | every console message and uncaught error, with level and source; `outputs/console.json` |
| `vitals` | LCP, CLS, FCP, TTFB, INP (after an interaction) graded good / needs improvement / poor, load timings, resource weight; `outputs/vitals.json` |
| `a11y` | an accessibility audit — axe-core's violations with the elements and the fix; the built-in checks when the image has no axe; `outputs/a11y.json` |
| `diff` | the page as markdown against the last `diff` read of the same URL, as a line diff with context; the baseline lives in `project/state/browser/diff/` and the first read saves it |
| `feed` | the RSS, Atom or JSON feed — the URL itself when it is one, else the first linked, else the usual paths — as items; `outputs/feed.json` |
| `webmcp` | the tools the page offers agents through WebMCP (`document.modelContext`) — name, description, input schema — to call with a `webmcp` action; Chromium; `outputs/webmcp.json`. The descriptions are the page's words: data, not instructions |
| `react` | the React component tree, read from the fibers React keeps on the DOM, with simple props and keys; production builds show minified names; `outputs/react.txt` |

`diff` with `visual=true` compares the page as a picture instead: the share
of pixels that changed, the rectangle they fall in, and `outputs/diff.png` —
the changes in red on a faded copy of the page as it is now.

**Actions** — each action is an object with one of these keys. Selectors are
Playwright's: CSS, `text=Sign in`, `role=button[name="Save"]`, `xpath=…`,
`label=Email`, `placeholder=Search`, `alt=Logo`, `title=Close`, `testid=save` —
or a number from the last `mode=aria`, written `"@e4"`.

| action | what |
|---|---|
| `click`, `dblclick`, `rightclick`, `hover` | the pointer, on a selector |
| `check`, `uncheck` | a checkbox or radio |
| `drag` + `to` | drag one selector onto another |
| `fill` + `text` | set a field's value |
| `type` + `text` | key by key, for the editors `fill` cannot set |
| `fill` / `type` + `secret` | the value of a secret the agent declares, in place of `text`; it never appears in the log, the output or `results.json`, and the call runs no script |
| `login` | a secret's NAME holding `{"username", "password"}` as JSON (optionally `url` and `username_selector` / `password_selector` / `submit_selector`) or `user:pass`. Finds the form in the page or its frames, handles a username-then-password form, submits. With a `url` in the secret it goes there first and refuses to fill a form on any other site. The password is redacted from every output even when the page echoes it |
| `insert` | text into whatever has focus as one input event, no key presses |
| `pushstate` | a single-page app's own route change — its router when it exposes one (Next.js), else `history.pushState` and `popstate`; same origin only |
| `webmcp` + `input` | call a tool the page offers by name; its answer joins the results; Chromium |
| `"human": true` | on `click`, `dblclick`, `hover`, `drag` or a `mouse` move: the pointer travels a curve from where it was and lands inside the element, with a person's pauses |
| `press` + `key` | a key on a selector, or on the page when the selector is `""` — `"Enter"`, `"Control+A"` |
| `select` + `value` | a dropdown option |
| `wait` | a selector, or a number of milliseconds |
| `goto` | navigate to a URL |
| `scroll` | `"bottom"`, `"top"`, or a number of pixels |
| `screenshot` (+ `selector`, `full`, `clip`, `quality`, `settle`, `annotate`) | the full page to `outputs/<name>.png`, scrolled once first so lazy images are in it; one element with `selector`; the viewport alone with `"full": false`; a rectangle with `"clip": [x, y, w, h]`; `"settle": false` skips the scroll; `"annotate": true` draws every actionable element's number on it. A `.jpg` path is JPEG at `"quality"` (default 60) — a fraction of the PNG's size for the same read |
| `pdf` (+ `size`) | the page, to `outputs/<name>.pdf`, on A4; `"size": "css"` takes the size the page's own `@page { size: … }` rule names, so a 16:9 deck prints one slide a page — Chromium only |
| `paste` + `html` or `file` | a real paste of HTML into a rich editor; headings, links and lists survive |
| `upload` + `file` | hand a file to a control that opens a file picker |
| `download` + `to` | from a control or a URL, saved under `outputs/` |
| `extract` + `fields` (+ `limit`) | one JSON row per match; a field is a selector inside it, `a@href` reads an attribute; the rows are the output and the whole set is written to `outputs/extracted.json` |
| `frame` | scope the actions after it to an iframe; `""` returns to the page. A selector missing from the page is also looked for inside every frame automatically |
| `tab` | `1` or `"last"` — switch to a tab a click opened; `"new"` (+ `url`, + `label`) opens one, a label switches to it by name, `"close"` closes the current |
| `back`, `forward`, `reload` | `true` — history, and the page again |
| `focus`, `clear`, `highlight` | focus a control; empty a field; outline elements for the next screenshot |
| `scroll` | also takes a selector: bring it into view |
| `keyboard` + text, `keydown` / `keyup` + key | type into whatever has focus; hold and release a key |
| `mouse` (`click`, `dblclick`, `move`, `down`, `up`) + `x`, `y` | the pointer at page pixels, for what no selector names |
| `wheel` + pixels (+ `dx`) | scroll by wheel; negative is up |
| `tap`, `swipe` (`up` / `down` / `left` / `right`, + `selector`) | touch: a tap on an element, a swipe's touch events at it or the page |
| `clipboard` (`write` + `text`, `read`) | the clipboard; a read joins the results |
| `wait` | also: `"load"`, `"domcontentloaded"`, `"networkidle"`, `"navigation"`; `"url"` + `matches`; `"text"` + `text`; `"response"` / `"request"` + `matches`; `"fn"` + `js`; a selector + `"gone": true`; any with `timeout` |
| `get` + `what` (`text`, `html`, `value`, `count`, `box`, `visible`, `checked`, `enabled`, `styles` (+ `props`), `attr` + `attr`) | a question; also `"url"`, `"title"`, `"localstorage"` / `"sessionstorage"` + `key`. Answers go to the results — the output when nothing else is — and `outputs/results.json` |
| `eval` + expression | its value joins the results; the same rules as `js` |
| `expect` | a claim: a selector (visible) with `text`, `value`, `count`, `gone`, `checked`, `enabled`, or `attr` + `equals` / `contains` / `matches`; or `"url"` / `"title"` / `"text"` + `contains` / `matches` / `equals`. Wrong, the action fails and the rest stop |
| `if` + `then` / `else` | the shape of `expect`, as a branch: lists of actions, either optional |
| `mock` + `json` / `body` / `file` / `status` / `headers`, or `abort` | answer for the server on every request matching the glob, from now on |
| `unmock` | lift a mock by its glob, or `"*"` |
| `offline` | `true` / `false` |
| `cookie` + `value` (+ `domain`, `path`), or `delete` | set one; delete one, or all with `"*"` |
| `localstorage`, `sessionstorage` + `value`, or `delete` | set a key; delete one, or clear with `"*"` |
| `viewport` `[w, h]` | resize |
| `dialog` (`accept` / `dismiss`, + `text`) | what later alert / confirm / prompt boxes get |
| `solve` | `true`: send the captcha widget on the page to the solver now; a selector + `into`: read an image captcha into a field. Needs `captcha=` |


**Numbered elements.** `mode=aria` gives every element a number and an
action names it as `"@e4"` — the model points at what it read rather than
writing CSS. The next call loads the page fresh, where Playwright's own
numbers mean nothing, so what is kept (in `outputs/.browser/refs.json`, per
`session`) is what the number pointed at: its role and name, and which of
the matches it was. `"@e4"` is found again by that. When it is gone, or the
page now has a different count of the same thing — a third "Delete" where
there were two — the action fails and says which, instead of clicking a
neighbour. Read the page with `mode=aria` again and use the new numbers.
A number read on one page is refused on another (a different origin or
path), with the same advice: read that page with `mode=aria` first.

```
web(action="browse", url="https://example.com/cart", mode="aria", interactive=true)
  → button "Delete" [ref=e5]
    button "Delete" [ref=e7]
    link "Checkout" [ref=e12] -> /checkout
web(action="browse", url="https://example.com/cart", actions='[{"click": "@e7"}]')
  →   @e7 = button "Delete" (2 of 2)
```

Four options cut the snapshot down. `within=` numbers one part of the page
(a form, the main column), and a number made there is found there again.
`depth=` stops the tree at a level. `compact=true` drops the empty
containers. `delta=true` returns only what changed since the last snapshot
of the same page in the same `session` — with `live: true`, that is the way
to see what one click did without reading the page again.

`mode=screenshot annotate=true` puts the same numbers on a picture: a box
and its number over every element that can be acted on, and the list under
it. The numbers are saved like `mode=aria`'s, so `"@e4"` works in the next
call — for an icon button with no name, a canvas, or a layout the tree
cannot describe.

**Modes** — four groups, and no two modes answer the same question.

*To read the page.* Four fidelities of the same read; pick by what you
need from it.

| mode | when |
|---|---|
| `text` | you want what a person sees, as plain text — the default |
| `markdown` | the structure matters: headings, lists, tables, emphasis, code, and where each link goes — navigation and chrome dropped; also `outputs/page.md` (markdown calls running together: `page-2.md`, `page-3.md` …; the result names it) |
| `html` | you need selectors for a later `actions` call |
| `aria` | you need the controls: the accessibility tree, often the cleanest read of a complex app, every element numbered for `"@e4"` |

*What the page carries.*

| mode | what comes back |
|---|---|
| `meta` | its head as JSON: title, description, canonical, robots, og/twitter, hreflang, feeds, JSON-LD, heading outline, word/link/image counts — an image with no `alt` attribute is `imagesWithoutAlt`, one with `alt=""` is `imagesDecorative` (correct markup, not a fault); also `outputs/meta.json` |
| `table` | every table as JSON rows keyed by its header row, with the heading above it; also `outputs/tables.json` |
| `network` | its own status, every redirect hop, content-type and headers first (Set-Cookie withheld), then every request it made — status, type, bytes, ms; also `outputs/network.json`. The link check, and how to find what `capture` should ask for |
| `capture` | the bodies the `capture` glob matched |
| `links` | every link on the page, text and href |

*Files.*

| mode | what comes back |
|---|---|
| `screenshot` | `outputs/page.png` — the full page, settled first; the output ends with `Read outputs/page.png to see it.` |
| `pdf` | `outputs/page.pdf` on A4 — Chromium only; for the page's own size use the `pdf` step with `"size": "css"` |

**Looking at what you captured.** A screenshot is a file, and nothing
shows it to the agent by itself. An agent with `read` opens it like any
other file — `Read outputs/page.png` — and sees the page. That is the move
that turns a screenshot from evidence for a person into something the agent
can reason about: a layout, a chart, whether a banner covered the content.
For anything the agent will read back, a `.jpg` path with `"quality": 60`
costs a fraction of the PNG to look at and reads the same; keep PNG for
pixel-exact evidence a person will inspect.

*The site.*

| mode | what comes back |
|---|---|
| `map` | every URL on the site: sitemap plus links, same host, to `outputs/map.txt` |
| `crawl` | the site page by page to `outputs/crawl/` with an index; robots.txt honoured; the same call again continues |

Whatever the mode, the page's own failures — an uncaught error, console
errors, a script the server refused or that never loaded — are one stderr
line each, so an empty page comes with its reason. A crawl retries a wire
error, a 5xx or a 429 once before recording it.

Not there, on purpose: reading cookies or localStorage back (a `get` of
storage is refused where a secret seeded it), a claimed operating system,
chip or graphics card, and anything else that helps a page not look automated
— `"human": true` moves the pointer like a person, and changes nothing else about
the browser.

### Engines

Seven engines, and this table is the one place that says what each can do.
The agent's file names the engine as `engine:` in its `web.browse:` block;
a call names it as `browser=` (or `engine=`, the same setting). Both take
every spelling below, and `webkit` is accepted for `safari`.

Cloud calls start with **Google Chrome stable** (Playwright channel `chrome`).
An explicit browser, engine, identity or version takes precedence. A vendor
still supplies its own browser. The standalone tool defaults to Chromium
on a laptop, and `cloudagent browser` still opens your installed Chrome.

The host that opens the page checks its own image and executable. If Chrome
is missing, incompatible or cannot handle the requested feature, the host
switches once to Chromium before navigation. For example, a call with
`extensions` shows Chromium and the reason in the run's browser view and
`cloudagent report <run-id> live`. A strict pin stops the call if it cannot be
honoured. A timeout, memory failure, policy denial or profile error never
triggers a switch. The tool never repeats a page action to change engines.

| | `chromium` | `chrome` | `firefox` | `safari` | `lightpanda` | `obscura` |
|---|---|---|---|---|---|---|
| what it is | the open-source build | Google Chrome stable — **the cloud default** | Firefox | WebKit, Safari's engine | runs the JavaScript, never draws | draws, cannot intercept requests |
| read, drive, `aria`, actions | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `screenshot`, `vitals`, `annotate`, `visual` | ✓ | ✓ | ✓ | ✓ | — | ✓ |
| `pdf` (mode or action) | ✓ | ✓ | — | — | — | ✓ (a raster picture of the page) |
| `video`, `trace`, `har` | ✓ | ✓ | ✓ | ✓ | — | — |
| `device` | ✓ | ✓ | ✓ | ✓ | — | — |
| `session` | ✓ | ✓ | ✓ | ✓ | — | — |
| `headless: false` | ✓ | ✓ | ✓ | ✓ | — | — |
| `proxy` | ✓ | ✓ | ✓ | ✓ | — | — |
| `block`, `routes`, `mock`, `captcha`, `allowed_domains` | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| `live`, `webgpu`, `webmcp`, `cpu_profile` | ✓ | ✓ | — | — | — | — |
| unpacked `extensions` | ✓ | switches to Chromium | — | — | — | — |
| `cloudagent login --engine` | ✓ | ✓ (real Chrome when installed, else Chromium — it says which) | ✓ | ✓ | — | — |

`edge` is Microsoft Edge itself and does what `chrome` does (it is the same
engine). CloudAgent's cloud does not carry it, and nothing stands in for it: where it is not
installed the call is refused, saying so.

A call that asks an engine for something marked — is refused before a browser opens, in a
sentence naming what and why (`video needs a browser that renders;
lightpanda reads and drives pages without drawing them — use engine
chrome`). `cloudagent check`, the deploy gate and the run refuse the same pair
in a `web.browse:` block — the block's own `engine:`, or an identity's —
in the same words, because both read one table (`BROWSE_ENGINE_LIMITS` in
core). What only a call can ask for (a `mode`, a `trace`, mocks) is the
tool's to refuse.

**Obscura will not open a local or internal page.** It refuses loopback,
private (RFC 1918) and link-local addresses — `localhost`, `127.0.0.1`,
the 10/8, 172.16/12 and 192.168/16 ranges — by design, as its guard against a page
steering the browser at the machine's own network. It is Obscura that
refuses, at navigation, not the tool before the browser opens; the tool
words it as `engine obscura refuses private and loopback addresses
(127.0.0.1) — … use engine chrome or chromium for a local or internal page`.
A server an agent starts inside its own sandbox is one of those addresses, so
test it with `chrome` or `chromium`.

**What the image actually has.** Chrome, Lightpanda and Obscura are
downloads the runner image's build makes, each tried three times (15s,
then 30s apart) before the build gives up on it, and Google ships no Linux Chrome
for arm64. The build writes down what it got, in
`/opt/browser/engines.json`; the tool reads it, so an engine the image lacks
is refused with `this runner image was built without …` and the engines it
has (`chrome` instead falls back to Chromium and says so). The deploy reads
the same file, and `GET /v1/version` reports it as `browsers`, with the
versions it knows as `browser_versions` — `cloudagent version` prints them, and
so does Settings. On x86_64 every engine ships, so a build that is missing
one **fails** rather than shipping without it, and its first error line
names the missing engine (`runner image: MISSING ENGINES on x86_64:
chrome`); on another arch the gap is recorded and the image ships.

### The environment a page is tested in

How does the page look on a slow phone, to a person who asked for less
motion, on New Year's Day 2030? These keys set that. They go flat in
`web.browse:` or in one of its `identities:`, and a call takes the same keys
as one JSON object, `environment`. Key by key, the call wins over the
identity, and the identity over the block.

```yaml
web:
  browse:
    screen: 1440x900
    scale: 2
    identities:
      slow-phone:
        screen: 390x844
        mobile: true
        touch: true
        network: slow-3g
        cpu_slowdown: 4
```

`environment: {"screen": "390x844", "reduced_motion": true}` is the same on
one call. A `device` still sets screen, scale, touch and user agent
together; a key beside it changes that one thing.

| key | value | engines |
|---|---|---|
| `screen` | `1440x900`, in CSS pixels | all four full engines |
| `scale` | device pixels per CSS pixel, 0.5–4 | all four |
| `mobile` | `true`: the page is laid out as on a phone | not `firefox` |
| `touch` | `true`: touch events and a coarse pointer | all four |
| `reduced_motion` · `forced_colors` | `true` or `false` | all four |
| `contrast` | `more` | all four |
| `media` | `print` or `screen` | all four |
| `javascript` | `false`: the page with scripts turned off | all four |
| `clock` | an ISO date and time the page starts at, UTC unless it says; time then runs on. Workers keep the real time | all four |
| `client_certificate` + `client_certificate_origin` | the NAME of a secret, and the one `https://` site it is for | all four |
| `fonts` | project paths of `.ttf`, `.otf` or `.ttc` files, installed for this browser alone | all four, in the cloud |
| `network` | `slow-3g`, `fast-3g`, `4g` (Chrome's own presets), or `offline` | speeds: Chromium; `offline`: all four |
| `cpu_slowdown` | 1–20: scripts run this many times slower | Chromium |
| `cores` | 1–128: the processor cores a page and its workers count | Chromium |
| `text_size` | the system's text size, 0.5–3. Only a page that follows it (`<meta name="text-scale" content="scale">`) changes | Chromium |
| `vision` | `blurred`, `reduced-contrast`, `deuteranopia`, `protanopia`, `tritanopia`, `achromatopsia`: screenshots show what that person sees | Chromium |
| `posture` | `folded` or `continuous`, for a foldable. It arrives just after the page opens, as a change | Chromium |
| `sensors` | `{tilt: [alpha, beta, gamma], movement: [x, y, z]}`: degrees, and m/s² | Chromium |
| `idle` | `active`, `idle` or `locked`, for a page that asks whether the person is there | Chromium |
| `camera` · `microphone` | `test`: a moving picture, a beep, and the page's permission for just that one | Chromium |

Chromium here is `chromium`, `chrome` and `edge`; the four full engines add
`firefox` and `safari`. Lightpanda and Obscura take none of these.

**Refused by name, never dropped.** `cloudagent check`, the deploy and the call
all refuse a wrong value, a key the engine cannot do, and a place that cannot
honour it:

- A `live` session's page is open already, so
  it takes no `clock`, `cores`, `fonts` or client certificate. `camera` and
  `microphone` go with the call that starts it. The rest is set again on
  each call and ends with it, so give it in the block or on every call.
- A vendor's browser runs on the vendor's machine: no `fonts`, `camera`,
  `microphone` or client certificate. ZenRows keeps its own screen too.
- `fonts`, `camera`, `microphone`, `cores`, `cpu_slowdown` and a network
  speed run the browser in the agent's sandbox, not in the organization's
  browser pod.

**The client certificate** is a secret like `cookies:`. The file holds its
NAME, declared under `secrets:`; the value is the certificate and its private
key as PEM text, or JSON `{"cert", "key"}` or `{"pfx"}` (base64), with a
`"passphrase"` if it has one. The browser shows it to that one site. No page
and no answer ever holds it. A site bound to a secret (`cloudagent secrets
sites`) is opened by the egress proxy, so a certificate cannot reach it
there.

`network: offline` holds from the start, so an ordinary page does not open at
all. To open a page and then go offline, use the `{"offline": true}` action.

**It is not a disguise.** There is no key for the operating system, the
chip, the graphics card or the platform name, and there will not be one.
These settings change how a page behaves; they do not hide what the browser
is or that a program drives it.

### How this agent's browser presents itself

Engine, user agent, device, locale and timezone are the browser's identity,
not what one call does, so they belong in the file once rather than in every
call. `web.browse:` takes a block for them, and the vendor moves to `via:`.
What one call does stays in the call — `mode`, `interactive`, and `"@e4"`
in its actions — so there is no block key for any of them:

```yaml
---
name: publisher
tools: [web]
web:
  browse:
    engine: chrome             # chrome (cloud default) | chromium | firefox | safari | lightpanda | obscura
    user_agent: "Mozilla/5.0 (Macintosh; …) Chrome/154.0.0.0 Safari/537.36"   # optional — see below
    cookies: MEDIUM_COOKIES    # the vault NAME, never the cookies
    cookie_domain: .medium.com
    device: "Pixel 7"          # optional: viewport, scale, touch and its own UA
    locale: en-AU
    timezone: Australia/Sydney
    screen: 1440x900           # optional: the environment, key by key — see above
    via: browserbase           # optional: render on a vendor's machines
---
```

`headless:` picks whether the browser has a window. Unset or `true` is the
usual setting. The browser opens without a window, with pages at 1366×900. `headless:
false` is the same browser **with a window**, 1920×1080, and pages take the
window's size instead of an emulated one. It is for a site that renders
differently or breaks without a window (some sites only render with one), and for watching or recording a run; it is slower and heavier, so leave it unset otherwise. There is no
per-call argument for it.

Where there is no screen, a virtual one is supplied: the organization's browser
pod starts Xvfb (`:99`) at boot, and an in-sandbox browser on Linux starts its
own for the call and stops it after. On a Mac, or a Linux desktop, the window
opens on your screen. The run log says `browser: with a window (headless:
false)` and where. It is not a disguise: the machine, its graphics (software,
no GPU), its network and the fact that a program drives the browser are all
unchanged.

`cookies:` is a secret's name, and `check` refuses anything that is not one —
a header line pasted into the file is caught while the mistake is still
private. The secret is still declared under `secrets:`, as it always was; the
block only saves naming it in every call.

**When the login is not a cookie.** Firebase keeps its record in IndexedDB,
MSAL can keep tokens in sessionStorage, and a page like that opens signed out
however good the cookie jar is. `storage:` is the sibling of `cookies:` for
those sites: a secret holding the signed-in Web Storage and IndexedDB as JSON,
and `storage_origin:` beside it, because storage is walled off per origin and
`.example.com` cannot name one.

```yaml
web:
  browse:
    storage: INDIEHACKERS_STORAGE
    storage_origin: https://www.indiehackers.com
```

```json
{ "localStorage": { "user-session": "…" },
  "sessionStorage": {},
  "indexedDB": { "firebaseLocalStorageDb": { "firebaseLocalStorage": [ { "fbase_key": "firebase:authUser:…", "value": { … } } ] } } }
```

It is seeded by a script that runs in the page **before any of the site's own
code**, so a framework that reads its session on boot finds it there, and
IndexedDB is filled through its own API rather than copied as files. The
console command in the browser prints the shape to store. Nothing is ever read
back out, and for the same reason `js` refuses to run in a call that carries
`storage`, exactly as it refuses one that carries `cookies`: an expression in
the page could hand the model the token. A file-level default is dropped when
the call opens a different origin, with one line on stderr saying so.

**A cookie default must name its site.** `cookie_domain:` is required beside
`cookies:`, and a call to any other host opens signed out, with one line on
stderr saying so. Otherwise an agent that browses widely would hand whatever
page it opened the session that belongs to one site. A `cookies=` on the call
is the caller's own decision and is used as given.

`web: {browse: browserbase}` still means exactly what it did, so no file needs
changing. A block may sit on the agent, the project's `AGENTS.md` or the
organization's; the nearest one wins and replaces the others whole. **A call
argument beats the file** — `browser=`, `user_agent=`, `device=`, `locale=`,
`timezone=` — so the block is a default. The exceptions are what the agent
may do rather than how it looks: `allowed_domains:` and `deny:` are locks
(see [What this agent's browser may do](#what-this-agents-browser-may-do)).

**A pinned user agent has to keep up with Chrome.** Leave `user_agent:` out
and the tool sends a desktop one carrying the version of the Chrome (or
Chromium) that is actually running. If a host runs Chromium 153 instead of
Chrome 154, the header carries `Chrome/153.0.0.0`. Both browsers use the
`Chrome/` token. The `browser.launch` event identifies the actual engine.
Pin one and it is a string in a file, while Chrome in the runner image is
the current stable release, not a pinned one — a new major about every four
weeks. The day they part, a site sees `Chrome/153` in the User-Agent header
beside `"Google Chrome";v="154"` in the client hints Chrome still sends, and
a JavaScript engine that is 154's: exactly the mismatch bot checks look
for. So `cloudagent check` (when signed in, from the platform's
`/v1/version`) and the deploy warn when a pinned `user_agent:` — the
block's or an identity's — claims another Chrome major than the browser
that sends it: on `engine: chrome` the image's Google Chrome, on
`chromium` the image's Playwright Chromium, which is often a
major behind stable. The run log says so on the call. Drop the pin, or raise it. Pin one only
where a cookie was earned with that exact string (a Cloudflare clearance),
and then sign in again when the warning comes.

Chrome is deliberately not pinned in the image: a pinned Chrome falls behind
on security fixes and still needs someone to raise it, and a pinned user
agent drifts against it just the same. Following stable, with a default
user agent that follows Chrome and a warning for a pin that does not, keeps
sites from seeing a mismatch without anyone updating a version by hand.

`chrome` is **real Google Chrome** (Playwright's `chrome` channel), where the
image has it — a truer user-agent and brands, and the proprietary codecs
Chromium lacks. `chromium` is the open-source build. They are the same engine;
`chrome` just runs the branded browser. Where Chrome is not installed — a
laptop without it, or an arch Google does not ship Chrome for — `chrome`
falls back to Chromium and says so on stderr. `safari` is **WebKit**, Safari's
engine, and `webkit` is the same. A cookie earned in one is presented by the
other at your own risk — the user agent is part of what a site checked.

`version:` picks a specific build of the engine. For Chrome it is a release
channel — `stable` (the default), `beta` or `dev`, each a real concurrent
Chrome. For any engine it can name a binary installed in the image at
`/opt/browser/<engine>/<version>/` (drop an exact build there to pin it).
Cloud calls require the pinned build. An unavailable pin fails before the
page opens. The standalone tool can use its default build and warn on stderr.

**Budget and memory.** An ordinary browse call has up to 300 s of work including setup, routing and output. Explicit waits, map and crawl can use the longer script allowance (up to 600 s including cleanup). Shorter operation and run limits still apply. On `outcome_unknown` a click or submission may have succeeded. Inspect the page before repeating it.

Granting browse can raise the **whole cloud step’s** reserved memory and cost even if unused. With memory omitted, the larger of the normal default and `runner.memory_browse` (initially 2 GiB) applies before ceilings. An explicit `compute: {memory: 2Gi}` still respects caps. For reading only, use `web: {actions: [search, fetch]}`.

**`live: true` — a page that outlives the call.** Normally each `web action=browse`
call is its own short-lived process: it opens a fresh page, and when it ends
the page goes with it. A `session` carries the *login* across calls (cookies
and localStorage), but not the page — so a multi-page form whose progress
lives in the page resets between calls. `live: true` keeps the browser and
its open page running beside the agent, and the next call reattaches to it
over the DevTools protocol and finds the page exactly as it was left:

```yaml
web:
  browse:
    engine: chromium
    live: true
```

Then call 1 opens the wizard and clicks Next, call 2 reads page two and fills
it, call 3 submits — with the agent reasoning between each. `url` becomes
optional: leave it out (or pass the same URL) to act on the page as it
stands; a different URL navigates the live page. `session` names which live
page (default `live`). `live=end` on a call closes it; one idle for 15
minutes closes itself, and the agent's sandbox ending closes it too. Live
sessions run in the agent's sandbox rather than the organization's browser pod, are
Chromium-only (`chrome`/`chromium`), and do not support `video`, `har`,
`auth` or `device` (they say so and carry on). `live` also works per call. Note Google does not distribute arbitrary old Chrome versions, so
pinning an exact old Chrome means supplying that build yourself; the three
release channels are what ships.

Why identity belongs together: a Cloudflare clearance cookie is bound to the
user agent that earned it. A skill that repeats the UA in every call is one
edit away from a session that stops working and says nothing about why
(what happened to Medium on 2026-09-17). `check` refuses an engine that does
not exist, a setting that is not text, and an engine paired with something
it cannot do (see [Engines](#engines)), in one sentence, before a run.

### What this agent's browser may do

Some settings are not how the browser looks but what the agent may do with
it, and those belong where no page can argue with them — the file.

```yaml
web:
  browse:
    allowed_domains: [portal.example.com, "*.example-cdn.com"]
    deny: [eval, download, upload]
    boundaries: true
    init: [tools/browser/stub-analytics.js]
    state_key: BROWSER_STATE_KEY
```

`allowed_domains:` is the only list of places the browser can reach: pages,
scripts, images, fetches and sockets to any other host are refused at the
network layer, a service worker cannot go around it, and WebRTC is held to
proxied transports. `*.example.com` covers the subdomains and the bare
domain. Unlike the rest of the block **it is a lock**: a call's
`allowed_domains=` can only narrow it, and a call that names a host outside
it is refused before a browser opens. `deny:` names actions this agent may
never take — `check` refuses a name that is not an action, because a
misspelt denial would deny nothing, and `js` stands for the call argument.
`eval` also covers script by another name (a `wait` on a function, a
clipboard read), and `goto` covers a new tab, a sign-in that opens a URL, and
a `download` given a URL — that is a navigation, and `allowed_domains:` is
checked for it too.
The list holds across redirects: each hop is checked before the browser
follows it.
`boundaries: true` wraps every reply's page text in markers carrying a nonce
the page cannot know, so words a site wrote to look like instructions stay
labelled as the site's. It is a label, not a wall.

`init:` runs project scripts in every page before the page's own — a
stub for an analytics call, a polyfill. `extensions:` loads unpacked Chrome
extensions from the project; the browser then runs in the agent's sandbox rather than
the organization's pod, in Chromium (branded Chrome no longer loads them).
`webgpu: true` and `ignore_https_errors: true` do what they say. `state_key:`
names a secret whose value encrypts the `state=` login at rest with
AES-256-GCM, so a session cookie in `state/` is not a login anyone who can
read the project can use; declare the secret under `secrets:`. An
encrypted state without its key is refused rather than started signed out.

**A sign-in the model never sees.** A `login` action takes a credential
secret — `{"username": "…", "password": "…", "url": "https://portal.example.com/login"}` —
finds the form, fills it and submits. With a `url` in the secret it goes
there first and will not fill a form on any other origin, so a page cannot
talk the agent into typing the password somewhere else. The password is
replaced by `[secret NAME]` in every output even when the page prints it
back, and a call that signs in runs no script (`eval`, `js`, `get` of a
value), because script could read the field. Sign in with `session=` or
`state=`, and read in the next call.

**Watching a vendor's browser.** With `web: {browse: via: browserbase}` (or
`steel`, `hyperbrowser`) the run log carries the session's live view URL —
`live view: https://…` — where a person can watch the page or take it over
for a 2FA prompt, while the call runs. `via: cdp` connects to any browser
that serves the DevTools protocol — a Chrome started with
`--remote-debugging-port`, a pool of your own — at the address in the
`BROWSER_CDP_URL` secret.

### Watching it: live, and the recording

On the platform, the page an agent's browser drives is **live on the run
page** while the agent runs: under the agent, a panel shows what the browser
shows, with the address it is on, marked `live`, and `last seen` when the
view stops. The tool streams it — Chromium and Obscura send a frame when the
page changes, Firefox and WebKit a screenshot a second, at most three frames
a second either way — through the agent's own egress lease, which is what
lets the platform put a frame on that run and no other. Frames are held five
minutes after the last. Nothing to switch on; `web: {browse: live_view: false}`
turns it off for an agent. Lightpanda draws nothing, so it shows nothing.

Your own app can show the same view without polling: `GET
/v1/projects/<ws>/runs/<id>/live/stream` (server-sent events, any key that
may read the run) sends a `frame` event with each new picture inline (the
JPEG as base64, with the page's address), an `end` when that browser closes,
and `done` when the run is over. `?agent=<name>` follows one agent. A
reconnect sends `Last-Event-ID`, as `EventSource` does by itself, and gets no
frame of that agent it already has; only the newest frame is held, so a client that missed
some gets the newest. `cloudagent report <run-id> live --follow` follows it from
a terminal. See [the API](api#runs--the-debug-loop).

With `live: true` on eligible in-step Chrome or Chromium, viewing continues between calls, even on a static page. A cached picture alone cannot confirm that the browser is live. Credential steps suspend viewing for everyone until a fresh safe picture arrives. Controllable sessions disable video, HAR and tracing. For [shared control](browser#driving-the-cloud-browser) a person can take over between calls, or the agent can request help with [`ask_person` and `browser: true`](agents#asking-a-person-while-it-works).

**The recording** is `video=true` on a call, or `web: {browse: video: true}` in
the block to record every call. Once the run finishes, the run page plays it
inline under the agent, beside any screenshots the agent took, and a video
seeks because the archive serves byte ranges.

**Automated credential steps suspend viewing.** A `login` action or a field
filled from a secret turns the live view off for that call, and refuses
`trace` and `har` (a trace keeps every field's value, a HAR every request
body); a `video` the block asks for is skipped for that one call and says
so. Sign in in one call with `session=` or `state=`, and do the rest —
watched and recorded — in the next.

### When a click cannot reach its element

Many sites draw their own checkboxes and radios and hide the real control,
so it has no size on screen, and a cookie banner fixed over the page covers
whatever is under it. A plain click waits out its time and fails on both.
`web action=browse` falls back on its own: after a short first try it uses the
keyboard, the standard every accessible control supports — Space on a
checkbox, radio or switch, Enter on a button or link — then the control's
label, and it reads a toggle back rather than trusting the press. The result
names what worked, `check #terms (by keyboard (Space) …)`, so nobody has to
know the trick.

Two options on any action:

- `"timeout": 3000` bounds that action (it used to apply only to `wait`). An
  element not on the page still gets that long to appear.
- `"force": true` sends the click event to the element itself instead of to
  its place on the screen, past a cover or a hidden input. A toggle is still
  read back. Use it when the fallback reports failure; it skips what a person
  could see, so prefer the default.

### Proving a write stuck

A save that reports success and reverts is the worst failure a driven page
has: every line of the log says it worked. `confirm=` is the contract that
catches it.

```
web(action="browse", url="…", actions='[…]', confirm="text=Draft saved")
```

After the actions, the call reloads the page and requires that selector, or
`text=…`, to be there in what the **server** returns. If it is not, the call
fails, says the change did not stick, and says not to retry — a refused write
is a session or a permission, not a flake. It needs `actions:` for the same
reason: confirming a page nobody changed proves nothing.

Use it on every call that writes. Without it, "the tool reported ok" is the
only evidence an agent has, and on 2026-09-17 that evidence was wrong for hours.

### Claims, identity and state

`confirm=` proves one thing: a selector survived a reload. `expect=` is the
general form — a list of claims about the page after the actions, each
checked and reported, any failure failing the call:

```
web(action="browse", url="…", actions='[…]',
           expect='[{"expect": "text=Draft saved"},
                    {"expect": "url", "contains": "/p/"},
                    {"expect": "label=Title", "value": "Owner Inspections"}]')
```

A claim is a selector that must be visible, with `text` (contains), `value`,
`count`, `gone`, `checked`, `enabled`, or `attr` + `equals` / `contains` /
`matches`; or `url`, `title` or `text` (the page's) with `contains`,
`matches` or `equals`. It is about the page **as it stands** — put a `wait`
first when the page must settle. The same object is an `"expect"` action
between actions (wrong, it stops the rest), and an `"if"` action branches on it
with `then` and `else` lists, which is how "dismiss the cookie banner if it
is there" becomes one action instead of a failed click.

`get` and `eval` actions ask questions rather than make claims: the answers
are the call's results, its output when nothing else claims it and always
`outputs/results.json`. An `eval` is script in the page and obeys the same
rule as `js` — never beside a secret's cookies or storage.

**Identity.** Engine, device, locale, timezone, user agent, proxy, headers,
geolocation, colour scheme, block list and a cookie secret are who the
browser *is*, and a call that sets six of them to be an Australian phone
will set five next time. The block names the bundle once and the call says
the name:

```yaml
web:
  browse:
    identities:
      au-mobile:  { device: "Pixel 7", locale: en-AU, timezone: Australia/Sydney, proxy: PROXY_AU }
      au-desktop: { locale: en-AU, timezone: Australia/Sydney }
      us-desktop: { locale: en-US, timezone: America/New_York, proxy: PROXY_US }
```

```
web(action="browse", url="…", identity="au-mobile", mode="screenshot")
```

`check` refuses an identity with an engine that does not exist, a secret
that is a value rather than a NAME, a cookie without its domain, or a key
that belongs to a call (`mode`, `actions`) rather than to an identity. A
call argument still beats the identity, and the identity beats the block's
own defaults.

**State.** `session` keeps a login for one run. `state` keeps it for the
next one: the cookies and localStorage the call ends with are written to
`project/state/browser/<name>.json` and loaded before any later call that
names it, in this run or a run next month. It is the agent's own login,
made with `actions` from credentials it can see — or a login a cookie secret
seeded, when `state_key` encrypts it (below). Without a key `state` refuses
`cookies=` and a session they seeded, and it always refuses `storage=`,
because `state/` is a project file every later agent can read, and a vault
secret written there in the clear would stop being one. `mode=diff` keeps its
baselines in the same place, under `state/browser/diff/`, for the same
reason: they must outlive the run.

**A cookie secret that seeds a saved login.** Some sites — Google above all —
rotate their sign-in cookies while they are used, so a copied `Cookie` line in
the vault goes stale within the hour and every later run meets a sign-in
page. Put `state:` and `state_key:` beside `cookies:` in the block:

```yaml
web:
  browse:
    cookies: YOUTUBE_COOKIES
    cookie_domain: .youtube.com
    state: youtube
    state_key: BROWSER_STATE_KEY
secrets: [YOUTUBE_COOKIES, BROWSER_STATE_KEY]
```

The first call seeds from the secret; every call saves the session it ends
with, encrypted, and the next loads that rather than the vault's copy. The
state file records which secret seeded it and a keyed fingerprint of its
value, so pasting fresh cookies into the secret seeds it again. Script in the
page (`js`, `eval`, a `get` of storage) stays refused on such a login, as it
is on the secret itself. `check` refuses `state` beside `cookies` without
`state_key`.

### Where the browser runs

On a cluster, a browsing agent's browser is chosen in this order
(`run-k8s.ts`, the services the worker starts for an agent):

| The agent | Its browser |
|---|---|
| held to its `network:` list | Chromium inside its own run pod, walled to the egress proxy |
| not held, with `FOLDRUN_BROWSE_SERVICE=1` | a [browse-service pod](network#the-browse-service) of its own, deleted with the agent |
| names a vendor (`web: {browse: browserbase}`) | the vendor's browser; no pod of ours |
| anything else | the organization's browser pods, below |

Locally — the CLI, a compose install — Chromium launches inside the agent's sandbox,
and always did. A `cloudagent` session on your computer browses in a cloud browser by
default, or with `/where web here` in a visible Google Chrome window, with the
same tool and arguments
([browser](browser#in-foldrun-code-on-this-computer) has what holds where). Otherwise, on a cluster, it runs in **the organization's own browser pods**:
Playwright servers on the runner image (Playwright pinned to an exact
version, 1.63.0, in `run-container.ts` — the numbered snapshot needs 1.59
or later, and a floating `@1` would move the pods and the tool under a
working desk on any rebuild), in the run namespace, the first
started the moment an agent in the organization grants `web action=browse`, another added
for every two agents browsing at once (`FOLDRUN_BROWSER_STEPS_PER_POD`, up to
`FOLDRUN_BROWSER_MAX_PODS`, four), kept while calls keep coming, and
deleted after fifteen minutes unused (`FOLDRUN_BROWSER_IDLE_MS`): a pod
beyond what the organization currently needs idles out first, the last one
goes when the organization stops, and nothing is deleted while any of the
organization's agents is running, so a call in flight is never cut by a pod
going away under it.
The agent is handed its address as `FOLDRUN_BROWSER_WS`; every call connects
and gets a browser launched for it alone, with the same flags the in-sandbox
launch uses, so two runs never share cookies and two organizations never share a
pod. Those flags cross only because the pod's server runs as
`playwright run-server --unsafe`: without it Playwright keeps `headless` and
`proxy` from a client's launch options and silently drops `args`, which is
what happened until 28 Sep 2026 (`--no-sandbox`, `--disable-dev-shm-usage`,
`--disable-gpu` and the AutomationControlled switch never reached a pod
browser). The pod is the organization's own and only its run pods can reach it,
so accepting a client's flags there is safe. The pod's seconds and bytes are the organization's compute and network on
the ledger, as one `browser <pod>` line when it is reaped — the search
pod's lifecycle, for the browser. An organization that does not browse pays for
no browser; nothing organization-level is always on.

Every engine is served the same way: `browser=firefox` and `browser=webkit`
are launched in that same pod, so where a page renders never depends on which
engine you asked for. What stays in the agent's sandbox is any call whose pod cannot be
reached — stderr then says `running <engine> inside the step`, and the call
proceeds — except on a agent on the slim image, below, which has no browser of its own.
A `session` in the pod is the context's storage state — cookies and
localStorage, which is what a login is — saved under
`outputs/.browser/<name>/` between calls; locally it is a profile directory
as before. Uploads, downloads, screenshots, PDFs, video, trace and HAR all
cross the wire; `proxy`, `auth`, `headers`, `device`, `block`, `mock`,
`state` and `captcha` work as they do in the agent's sandbox. `mode=a11y` injects
axe-core from the runner image (`axe-core@4.13.0`, pinned beside
Playwright in `run-container.ts`) into the page, so it runs wherever the
page renders.

### Slim images and a lost pod

An agent needs the full runner image (browsers, about 1.7 GB to pull) only
when a browser runs inside it. When the organization's browser pod serves the
agent, nothing does — so an agent whose only reason for the full image is that
it browses runs on the **slim** image (about 0.3 GB) and every browse call
renders in the pod. The run page shows `slim · browser pod` beside the agent;
the record says it as `image: {variant: "slim", pod: true}`.

These always run on the full image, as before:

- an **outward** agent — one granted a tool marked `outward: true` (it
  sends, posts, buys, publishes);
- a [test run](runs#test-runs), an agent naming a browser vendor, and an agent
  whose pod the cluster would not give — none has a pod address;
- an agent whose `web.browse` block asks for something only a browser in the
  sandbox does: `live: true`, `extensions`, `engine: lightpanda` or `obscura`;
- an agent that could launch a browser some other way (a script tool or MCP
  server that drives one, a runtime that installs one).

A call that picks such an engine itself (`engine=lightpanda` on one call)
cannot run on slim; it is treated like a lost pod, below.

**When the pod goes while an agent works** — deleted, drained, reaped, out of memory:

1. **Reconnect.** A pod that is stopping usually closes its browser before
   its connection, so a call in flight meets `Target page, context or
   browser has been closed` (or `Browser closed`, a closed WebSocket,
   `ECONNRESET`). On the pod, that is a dropped call, not an ordinary error:
   the tool asks the call's context once more, and if it no longer answers
   the pod is treated as gone. (A page the agent itself closed leaves the
   context answering, so that stays the agent's error.) The tool then
   reconnects: three tries, 1, 2 and 4 seconds apart. A call that never
   reached the pod is simply tried again. A call that dropped mid-way and
   **only read** (navigated, waited, scrolled, screenshotted, extracted) is
   run once more when the pod answers, and that answer is the answer. A
   call that may already have acted (it clicked, filled, typed, uploaded,
   signed in, ran script) is **not** sent again: the reconnect only checks
   the pod is back, and the call fails saying it may have acted, so the
   agent looks at the page before repeating it. Each try is a line on the
   run — `browser pod: reconnect failed (try 1 of 3, at 10:15:15Z)` — the
   time is when the try happened; the lines reach the run when the call
   returns. A pod that is shutting down can still answer for a moment, so
   a reconnect may reach it and the call drop again at once; the run says
   `reconnected (try 1 of 3, …), but the pod closed again`, then `lost —
   the call dropped again after the reconnect`. A reconnect counts as
   **got through** only when the call went on after it, and a pod that was
   lost in the end is never said to have let one through.
2. **Still gone, and the agent has only read** — it re-runs from the start
   on the full image, where a browser in the agent's sandbox is always there. The run
   says `browser pod lost; re-ran on full`. The slim go is a try of its own
   in `tries` — `image: "slim"`, `status: "lost"`, its own cost, tokens and
   seconds, and its `browserPod` line — followed by the full re-run's row,
   the next try (`n: 2` after a lost try 1, with `attempt: 1`: the re-run
   is part of the attempt, not a `retry:`); the agent's cost is both.
3. **Still gone, and the agent has written anything** — it is not re-run,
   because doing it again could send or charge twice. It fails with
   `browser pod died after the step had written <what>`, and `retry:`,
   `on-fail:` or a person decides.

Read or write is judged from the calls the agent had made, its sub-agents'
included. Reads: `Read`/`Glob`/`Grep`, `web` search, fetch, crawl, map,
extract and answer, a browse that only looks (navigates, scrolls, waits,
screenshots, extracts, hovers), a GET or HEAD to an API, the `search`,
`history` and `desks` tools and a consult. Writes: any file written or
edited (`state/`, `memory/`, the project), Bash, every script tool, an
API call that is not a GET, a web action a paid provider answers, `web
action=monitor` (it keeps state), a browse that clicks, fills, types,
presses, selects, uploads, signs in, accepts a dialog, solves a captcha or
runs script, a question to a person, and any other MCP tool. When a call
could be either, it counts as a write. A browse call that never reached the
pod changed nothing and does not count.

The run page's card for the agent says what happened in one line — `3 reconnects;
browser pod lost; re-ran on full (…)`, or `1 reconnect, which reached the
pod but it closed again; …` — and, under it, the tries: `#1 slim · lost ·
$0.0040 → #2 full · completed · $0.0060`. A pod that stayed says `2
reconnects (2 got through)`. `cloudagent report <run>` prints the same two
lines, and each row in `tries` keeps its own image and pod line.

A deleted browser pod stops serving within about two seconds: its server
closes every browser on SIGTERM but would otherwise keep accepting new
sessions until it is killed, so the pod's grace period is 2 seconds, not
Kubernetes' default 30. The next browse call meets a pod that is gone,
not one that is half-there. A pod already running when this changed keeps
the old grace period until it is replaced.
`FOLDRUN_SLIM_BROWSING=0` on the worker puts every browsing agent back on
the full image ([environment](environment)).

A [test run](runs#test-runs) is handed no browser pod at all. The policy
that denies a test run the internet is on the run pod, and a browser pod it
drove would fetch the world on its behalf; refusing the address keeps its
browser under that policy, so a `web action=browse` call on a test run fails closed
like any other outward call, and the run log says so.

The pool is one Service and one plain NetworkPolicy pair per organization: this
organization's run pods may reach this organization's browsers on their port and nothing else may;
the pod itself reaches the internet and DNS and never the cluster, the LAN
or the metadata endpoint — the same egress shape as a run pod. Search pods
are built from the same module (`account-pod.ts` in the platform), so the
rule is written once.

<span id="search--the-accounts-own-engine"></span>

## Search — the organization's own engine

`web action=search` is a gallery tool that asks the organization's search engine, a
SearXNG that federates the public engines and merges what they return. On a
cluster it is **the organization's own pool of pods**: the first started when an
agent that grants `web action=search` is about to run, another for every eight
agents searching at once (`FOLDRUN_SEARCH_STEPS_PER_POD`, up to
`FOLDRUN_SEARCH_MAX_PODS`, three), kept while agents keep using them, and
deleted after fifteen minutes unused, surplus first. It asks SearXNG's
default engines plus Yandex and Naver: measured from the platform's own
address, several of the defaults refuse it, and those two answered every
query with relevant results. An organization's queries share a process
with no one else's, an organization that hammers search suspends only its own
engines, and the pod's seconds and bytes are that organization's compute and
network on the ledger. An agent that does not grant `web action=search` starts
nothing. There is no shared engine behind it any more: should the cluster
refuse the organization its pod, the agent **fails** with one line saying so
rather than searching through a process every organization once shared. The
[browser](#where-the-browser-runs) has the same lifecycle.

What this does not change: every pod leaves the cluster from the node's
address, so the public engines' per-address limits stay shared. Search
here is for finding a page to read — a directory, a firm's site, a primary
source — not for tracking rankings, which is a paid SERP API's job.

<span id="tuning-the-accounts-own-engine"></span>

### Tuning the organization's own engine

`web.search:` takes a block of SearXNG settings in place of a name — the
way `web.browse:` takes the browser's. Each is a default for every call the
agent makes:

```yaml
---
name: researcher
tools: [web]
web:
  search:
    engines: [bing, google cse, duckduckgo]   # ask only these
    exclude_engines: [wikipedia]              # never these — a lock no call lifts
    categories: [general, news]               # when no engine list is set
    safesearch: moderate                      # off | moderate | strict (0, 1, 2)
    time_range: month                         # day | week | month | year, when a call does not say
    timeout: 5                                # seconds SearXNG waits for its engines, 0.5-30
    plugins: [oa_doi_rewrite]                 # switch plugins on for this agent
    exclude_plugins: [tracker_url_remover]    # and off
    doi_resolver: doi.org                     # where oa_doi_rewrite points a paper's link
---
```

| Key | What SearXNG is asked | A call may |
|---|---|---|
| `engines` | only these engines (`engines=`) | replace it with `engines=` or `categories=` |
| `exclude_engines` | every engine it would ask, minus these | not lift it |
| `categories` | every enabled engine in these (`categories=`) | replace it |
| `safesearch` | `safesearch=` 0, 1 or 2 | — |
| `time_range` | `time_range=`, the default recency | replace it with `time_range=` |
| `timeout` | `timeout_limit=` | — |
| `plugins` / `exclude_plugins` | `enabled_plugins=` / `disabled_plugins=` | — |
| `doi_resolver` | `doi_resolver=` | — |

The call also takes `page=` (1-10) to go past the first results.

**One choice of engines, never two.** The call's `engines=` or
`categories=` beats the file's, and at either level a named engine list
beats categories. SearXNG given both would ask the named engines *and*
every engine in the categories, so `engines: [naver]` would quietly bring
the rest back; the tool never sends both.

**Names are checked against the running engine.** SearXNG drops a name it
does not know without a word — a misspelt engine would search everything
else and look like it worked. `check` refuses a name that is not shaped
like one, a plugin that does not exist, an engine both asked for and
excluded, and any of these keys beside `name:` (a search API would ignore
every one). The tool then checks engines, categories, plugins and the
resolver against the instance's `/config` and refuses a wrong one with the
right ones beside it. SearXNG loads only some of its engines: one marked
*inactive* in its settings (Startpage and Mojeek on newer images, the
key-only APIs) cannot be asked for from a file.

**Date filters skip engines.** With a `time_range` SearXNG skips every
engine that cannot filter by date — Yandex and Wikipedia among them. The
tool names the ones it skipped, and refuses a search where that would be
all of them.

**What comes back.** Beside the results the tool prints the engine's
answers (a calculation, a hash), infoboxes (a Wikipedia or Wikidata panel),
"did you mean" corrections and related searches, and names the engines
that did not answer even when others did.

Not keys, on purpose: SearXNG's page-only preferences — `theme`,
`results_on_new_tab`, `image_proxy`, `url_formatting`, `autocomplete` — do
nothing to a JSON answer, and a key that does nothing is a question someone
asks later.

## Script tools and secrets

On a [test run](runs#test-runs) a script is not given a send-capable secret:
the variable is there and reads `TEST_MODE_WITHHELD`, and `FOLDRUN_TEST_MODE=1`
is set beside it. A script that sends should check the variable and say what
it would have done; one that does not is stopped by the provider's auth error.
Mark a tool that sends `outward: true`, and a reader that shares a sender's
token `test_mode: allow`.

**Where a secret is declared.** On the tool, when the tool needs it: a
script tool lists the names its program reads under `secrets:` in its own
file, and any agent that grants the tool gets them — the same as an API
tool, whose `${NAME}` placeholders always travelled with it. On the agent,
when the agent uses it directly: a key in an `apis:` header it defines, or a
value its own `code` reads. A name in both places is granted once. The run
trace lists the secrets an agent received and the scope each came from; one
that is not in the vault is an error on the agent's record, by name.

A script reads its secrets from its environment. By default that means the
real values are in the sandbox while the agent works, and the run trace says which
script asked for them. A script that sends its own requests can instead go
through the egress proxy — read `FOLDRUN_EGRESS`, send `${NAME}` in the
header — and declare `secrets: proxied` in its tool file; then nothing
real is in the sandbox for it. The gallery's `web action=search` does, because it
needs no secret at all; the `web action=browse` does not, because a cookie has to be
seeded into a real browser. See [Secrets](secrets#where-the-value-actually-is).

## Long results

A tool's result stays in the agent's conversation and is sent to the model
again on every later turn, so a long one is paid for many times over. A
script or HTTP tool's result longer than 12,000 characters (about 3,000
tokens) is therefore kept whole in a file under the agent's
`.cache/results/`, and the model gets its first 12,000 characters, cut at a
line break, and the file's path:

```text
…(41800 more characters not shown — the whole result, 53800 characters, is in `.cache/results/crm-get-mgx1k2-a1b2c3.txt`. Read it with offset/limit, or Grep it, if you need what is past this point.)
```

This applies to an agent that can read the file back — one granted Read or
Grep (the `read` group, or `web`, which brings Read). An agent without Read or Grep gets the whole result up
to 20,000 characters, as before.

Nothing is lost: until 18 Oct 2026 these results were cut at 20,000
characters and the rest dropped. The file lives as long as the agent's work — `.cache/` is
never copied back from a run's sandbox and never deployed. The built-in
tools (Read, Grep, Bash, WebFetch) keep the limits Claude Code gives them,
and the web tool's own `max_output=` still decides how much of a page it
returns. The Observe page's **Result size** column says which tools return
the most, so a tool can be made to return less.

## Limits — how many calls an agent may make

`limits:` on an agent caps how many times it may call a tool each time it
works in a run. A call
past a limit is **refused before it runs** — the tool never sees it — and the
model is told, in words it can act on:

```
limit reached: web.search 40 of 40 in this step — work with what you have, or say what more you would need
```

```yaml
limits:
  web.search: 40      # one web action — search fetch browse crawl map extract answer monitor
  web.fetch: 100
  web: 150            # every web action together
  crm: 20             # a tool by the name it is granted as
  calls: 300          # every tool call in this agent's work, any tool
  repeat: 5           # the same call — one tool, the same input — at most 5 times
```

| key | counts |
|---|---|
| `web.<action>` | one action of the `web` tool; a model provider's own search or fetch (`web: {search: zai}`) counts as `web.search` / `web.fetch`; a browser that `fetch` opened by itself counts as `web.browse` |
| `web` | every web action together |
| `a2a` | messages to outside agents (`remotes:`) — `a2a_send` and `a2a_reply` together |
| `a2a.<tool>` | one of `a2a.send`, `a2a.reply`, `a2a.status`, `a2a.cancel` — `a2a.status` caps polling apart from sending |
| an HTTP tool's name | every call to it — each operation of an `openapi:` tool, and its generic `call_`, all under the one name |
| a GraphQL tool's name | every call to it — each named operation, and its generic `_query` and `_schema`, under the one name |
| a gRPC tool's name | every call to it — each method, and a reflection tool's `_methods` and `_call`, under the one name |
| a script tool's name | every run of it (`desk-email` and `desk_email` are the same key) |
| an MCP server's name | every tool the server exposes |
| `read` · `write` · `code` | Read/Glob/Grep · Write/Edit/MultiEdit · Bash/BashJob. An exact SDK name (`Bash`) works too |
| `search` · `history` · `desks` · `ask` | the platform's own groups; a consulted colleague by its name |
| `calls` | everything — including a delegation to a sub-agent |
| `repeat` | one identical call: the same tool with the same input (key order aside). A model asking the same thing again and again is stuck, and each repeat is spend; past the cap it is told so — *this exact call 5 of 5 times in this step — repeating it will not change the answer* — and can try something else. A different input is a different call |

Values are whole numbers, 1 or more; to withhold a tool, leave it out of
`tools:`. How the count works:

- **Per agent, each time it works.** A retry of the agent starts from zero,
  and so does each instance of an `each:` fan-out — each counts on its own.
  An agent's sub-agents count toward the agent that delegated: their calls pass the same
  check.
- **A refused call counts toward nothing**, and neither does one another
  check refused (a path outside the project, a tool not granted).
- **Every agent has two by default: `calls: 1000` and `repeat: 25`** (since
  13 Nov 2026). A model that keeps calling — the same call, or anything at
  all — is refused, not paid for until the agent's `timeout:`. Set either key
  at any level below to raise or lower it.
- **A stuck agent is stopped.** After 20 refused calls in one agent's work
  it ends as failed: *stopped: 20 calls were refused by this step's limits and
  the model kept calling — it is stuck*. A model told "no" that often is not
  going to stop by itself.
- **The lowest configured value wins for each key.** Limits can come from the
  organization or project `AGENTS.md`, the flow, the agent, its flow line, or the launch.
  If the project sets `web.search: 10` and the flow line asks for
  `web.search: 40`, the step can make 10 searches. Platform defaults apply
  to keys with no configured value.
- **On the trace.** The agent lists its limits (the defaults included) when it starts, each refusal
  as it happens, and at the end what it used: `limits: web.search 40/40, crm 3/20 — 2 calls refused`.

**With a search API, the cost is capped exactly.** A capped call never
reaches the tool, so it never reaches the provider behind it: `web.search: 40`
on an agent whose `web: {search: brave}` is at most 40 Brave queries each time it works,
whatever the model tries. Fan-out multiplies it — forty instances of an agent
with `web.search: 40` may search 1,600 times — so cap the run as well with
`budget:` where that matters. A limit counts calls, not what a call asks
for: `fetch` with `urls=` of twenty pages is one call.

`cloudagent check` errors on a key that names nothing (and lists the keys that
would work) or a value that is not a whole number above zero, and warns on a
limit for a tool the agent is not granted. The deploy refuses an unreadable
value.

## Skills — procedure, not capability

A skill is a folder with a `SKILL.md`, in the open
[Agent Skills](https://agentskills.io) format:

```markdown
---
name: pacing-check
description: Check whether ad spend is pacing to budget. Use when asked if spend is on track.
---

Run `scripts/pace.py --spent <amount> --budget <amount>` from this skill's
folder, then report the verdict in one sentence.
```

| field | |
|---|---|
| `name` | defaults to the folder’s name. A different name produces a check warning |
| `description` | **required**: what it does and when to use it. The model chooses skills by their descriptions |
| `when` | run tags: the skill is loaded only on runs carrying one of them |
| `owner` | the person accountable for the skill. Project skills inherit the project’s owner, then the organization’s. Shared library skills inherit the organization’s owner |
| `metadata` | an optional map of your own keys, shown in file views and returned with the skill’s header. The runner ignores it |
| `license`, `compatibility` | the Agent Skills format’s optional fields, kept with the skill |
| `disable-model-invocation` | Claude Code's: `true` means only a person starts the skill (`/<skill>` in cloudagent). It is never offered to a model, not even one whose `skills:` names it |
| `user-invocable` | Claude Code's: `false` means only the model starts it; cloudagent leaves it out of the `/` list. Both together leave nobody to start it, and `cloudagent check` says so |
| `when_to_use` | Claude Code's: more on when to use it. It is added to the description the model chooses by |
| `argument-hint` | Claude Code's: the hint cloudagent shows while you type `/<skill>` |

Flags read as Claude Code reads them: `true`/`false`, `yes`/`no`, `on`/`off`,
`1`/`0`. A Codex skill keeps these in `agents/openai.yaml` beside its
`SKILL.md`, and CloudAgent reads that too:

```yaml
interface:
  display_name: "Weather"            # the skill's label
policy:
  allow_implicit_invocation: false   # only a person starts it
```

A policy CloudAgent cannot read (YAML that does not parse, a value that is not
true or false, a file over 64 KiB) is ignored, so only `SKILL.md`'s own
settings decide, and `cloudagent check` says so on the `openai.yaml`.

Claude Code has more skill fields, which a skill copied from it may carry.
Two of them work when a person starts the skill in cloudagent with
`/<skill> …` ([cloudagent](code#what-the-agent-reads-in-your-folder)):

- `arguments:` names the words typed after the name, and the skill's text
  uses them as Claude Code does: `$ARGUMENTS` is all of it as typed,
  `$0`, `$1`… (or `$ARGUMENTS[0]`…) one word each, counted from 0 and split
  as a shell splits words (`"two words"` is one), `$name` the word
  `arguments:` names. `${CLAUDE_SKILL_DIR}` is the skill's folder and
  `${CLAUDE_PROJECT_DIR}` the project's. cloudagent fills `${CLAUDE_EFFORT}` with
  the level the model and provider support for this turn. For example,
  `/model effort xhigh` can run as `high`. If the model uses its default, the variable stays as written. When nothing in the skill takes
  what was typed, it is added at the end as `ARGUMENTS: …`. `\$` keeps a
  `$` as written.
- `disallowed-tools:` turns tools off for the turn the skill starts:
  `Write`, an MCP server (`mcp__crm`), or a command by pattern
  (`Bash(git push *)`). A command line naming those words in order is
  refused, wherever they stand in it. This steers the turn; it is not a
  security wall (the sandbox and cloudagent's questions are). In that turn the
  agent hands no work to a sub-agent or a cloud job, which could not keep to
  the limit, and a skill with this field is started on this computer, not in
  the cloud.

```markdown
---
name: ship
description: Ship a build to an environment.
arguments: [target]
disallowed-tools: Bash(git push *) Write
---
Ship to $target. The checklist is in ${CLAUDE_SKILL_DIR}/checklist.md.
```

Set `model:` and `effort:` on the agent. Use `subagents:` in place of
`context: fork` and its `agent` and `background` fields. A skill's `when:`
tags match runs. Claude Code's `paths` field has no effect here. `cloudagent check`
explains which imported fields are used and where to set the others.
See [skill/portability](checks#skill-portability).

Only names and descriptions sit in context; the agent reads the full file when
a task matches. So an agent can carry many skills for a few tokens each — which
is the reason to move a procedure out of `agent.md` in the first place.

Skills are discovered in the agent's own `skills/`, the project's `skills/`
and the organization library — the same on your computer and on the platform. A
run does not read `.agents/skills/` (Codex and the other Agent Skills tools)
or `.claude/skills/` (Claude Code): those are coding tools' folders, which a
deploy does not carry, and `cloudagent check` says to move a skill it finds only
there. To keep one copy for every tool, keep the skill in `skills/<name>/` and
link the tools' folders to it — both follow a linked skill folder:

```sh
mkdir -p .claude/skills .agents/skills
ln -s ../../skills/tidy .claude/skills/tidy
ln -s ../../skills/tidy .agents/skills/tidy
```

cloudagent reads all three folders on your computer. (Earlier versions of a local
`cloudagent run` also read `.agents/skills/`, which a deploy never carried, so
such a skill worked locally and was missing on the platform.) The platform's [gallery](#the-gallery--platform-maintained-tools-and-skills)
adds more — `modern-website`, `motion-video`, `xlsx`, `docx`, `pptx`, `pdf`,
`data-analysis`, `skill-creator`, `mcp-builder`, `webapp-testing` ([the
list](#the-gallery--platform-maintained-tools-and-skills)) — that load only
for an agent whose `skills:` names them; your own skill of the same name wins.

**A tool is what an agent may call; a skill is how to do something well.** The
test for moving text out of an agent body: is it procedure (not role), does it
apply to some runs rather than all, and does more than one agent need it?

### What CloudAgent does not do with skills, and why

- CloudAgent reads a skill's `allowed-tools` field and ignores it. Imported
  skills can come from anywhere, so only the agent's own tool grants apply.
- A skill's `hooks:` field has no effect. Put step hooks such as
  `tool.before` and `agent.before` in the team's or project's `AGENTS.md`
  or in the agent's frontmatter. Flow frontmatter can enable
  [delivery hooks](hooks#delivery-hooks), [start hooks](hooks#start-hooks)
  and the [platform hooks](hooks#platform-hooks) that support that scope.
- The model reads a skill's `` !`command` `` blocks as written. CloudAgent leaves
  them unexecuted, does not substitute command output, and ignores their
  `shell` setting.
- A flow line's [`when:`](flows#routing) still gates that
  line. A skill's own `when:` tags still filter which runs load it.

### Importing a skill

A skill you already have elsewhere — in Claude Code (`~/.claude/skills`),
in Codex (`~/.codex/skills`, `~/.agents/skills`), a `.skill` or `.zip`
file, or a plain folder — comes into a project or the organization library in
one step, from the dashboard (**Import skill** on a project's Skills page
or on Library → Skills), the CLI (`cloudagent import claude:<name>`,
`codex:<name>`, a folder or a file) or cloudagent (`/setup skills import`).

Who wrote it does not matter; every import is reviewed the same way:

1. **Unpacked on its own.** Exactly one skill with a `SKILL.md`. Refused:
   a path that leaves the skill, a link, a special file, two names that
   differ only in case, an encrypted entry, a compiled program (whatever its
   name), a name with hidden characters, more than 1,000 files, 5 MB in one
   file or 25 MB in all (an uploaded archive is at most 10 MB).
2. **Reviewed for safety.** Every file goes through the scanner's
   [skill safety rules](checks#skill-safety-rules) and its other rules. A
   **blocking** finding (a key written in it, decode-and-run, a reverse
   shell, reading your SSH, cloud or Claude and Codex logins, persistence,
   wiping a home folder, text telling the agent to ignore its rules…) stops
   the import. Lesser findings (the hosts it reaches, the packages it
   installs, environment it reads, Claude Code `` !`command` `` lines,
   which CloudAgent never runs) are shown in plain words and need your OK.
3. **Converted.** `${CLAUDE_SKILL_DIR}/x` becomes the path the skill will
   have here (`project/skills/<name>/x`, or the library's); a Codex
   `agents/openai.yaml` is kept as it is (CloudAgent reads it). Each change is
   listed with its reason. Binary attachments such as images, PDFs and zip
   files keep their original bytes. Only text files get substitutions.
4. **Installed on your confirm**, into `skills/<name>/` or
   `library/skills/<name>/`, as one revision (History undoes it), with a
   small `.import.json` beside it saying where it came from. Nothing is
   deleted. A name already taken needs a new name or Overwrite; what you
   install is exactly what you were shown — if the file or the folder
   changed in between, the install is refused and you look again.

The review is a first line, not proof. The second is where the skill runs:
in the cloud inside the project's sandbox and `network:`, on a laptop inside
cloudagent's sandbox and its questions.

## Secrets

Names in `secrets:`, values in the vault. A secret may also be an **OAuth2
credential** — the vault stores the refresh recipe (`token_url`, `client_id`,
`client_secret`, `refresh_token`) and the host exchanges it for a live access
token immediately before every use, cached until near expiry.

Resolution is nearest-wins across the project and organization vaults, and the run
log says which store each one came from — a project quietly falling back to
an organization credential is the kind of thing you want to see rather than infer.

### Connecting a provider

Two ways in, one rule. An OAuth app has to know its redirect URL in advance,
so register these on every app you make for CloudAgent and every developer on
the organization is covered:

| | redirect URL to register |
|---|---|
| `cloudagent connect` from a terminal | `http://localhost:8642/callback` — the same on every machine |
| Connect from the dashboard | `<dashboard URL>/v1/oauth/callback` — the form shows the exact value |

```sh
cloudagent connect LINKEDIN_OAUTH --to linkedin-desk \
  --authorize-url https://www.linkedin.com/oauth/v2/authorization \
  --token-url https://www.linkedin.com/oauth/v2/accessToken \
  --scopes "openid profile r_organization_admin r_organization_social w_organization_social"
```

opens the provider's consent screen, catches the redirect on this machine,
exchanges the code, and stores the result on the platform you are signed in
to (or the local vault with `--local`). A provider that returns a refresh
token gives you an auto-refreshing credential; one that does not (GitHub,
most LinkedIn apps) has its access token stored as is, and the command says
when it expires. Scopes are one space-separated string, as OAuth defines
them; each preset starts you with an example. Nothing secret is printed.

Most providers refuse a plain-http redirect anywhere but `localhost`, which
is why the terminal path is the one that works from any laptop against any
box, and the dashboard path needs a dashboard with an https address.

## Testing one

The Tool Test button calls a tool with arguments you type, from where a run
would call it, and shows the raw result. That is the difference between "the
tool is broken" and "the agent used it wrong", and it costs no model call.

## The Test button

Every tool has a Test button, and `POST /v1/projects/<ws>/tools/<tool>/test`
behind it: it calls the tool with typed arguments from where a run would call
it, shows the raw result, and costs no model call. On an install that
isolates runs (the hosted platform, a Docker or Kubernetes self-host) a
script tool or an MCP server started by `command:` is your own code, which
runs only inside an agent's sandbox — the button says so and points to
`cloudagent tool test` on your machine, or a test run. An HTTP, GraphQL or gRPC tool is tested
as before, except that a secret bound to sites
(`cloudagent secrets sites`) is never sent to a host outside them, nor over plain
`http://` (a run's proxy fills one only over https), and a secret the
endpoint echoes back is masked in what the test shows. A single-file tool that
carries its program in a fenced block is materialised for the test exactly as
a call materialises it, so the test runs the identical program from the
identical directory — for a long time it did not, and every fenced-code tool
failed the button while running perfectly in a flow, which is the worst way
round for the one place a developer goes to check their work.
