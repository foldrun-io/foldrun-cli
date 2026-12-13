# A2A: outside agents

[A2A](https://a2a-protocol.org/v1.0.0/specification/) (Agent2Agent) is an
open protocol for one agent to hand a task to another agent run by somebody
else. foldrun speaks the released **1.0** version, over JSON-RPC 2.0 on HTTP,
in both directions:

- **Serving:** you publish a flow, and an outside agent holding an A2A key
  sends it a request, follows the task, and reads the result.
- **Calling:** an agent of yours lists outside agents in `remotes:` and calls
  them with four tools.

Your own files do not change shape for either. A2A is a door at the edge: a
published flow is the same flow, and a remote is reached the way an `apis:`
entry is.

## Publishing a flow

A flow is served over A2A when its frontmatter says so:

```markdown
---
trigger: manual
a2a:
  publish: true
  name: Lead researcher               # the agent card's name; else the flow's
  description: Finds three qualified leads for a business type and city.
  examples: ["Dentists in Perth", "Accountants in Hobart"]
  public_card: false                  # true: the card is readable without a key
  input:                              # optional: a JSON Schema the request's data part must match
    type: object
    required: [city]
    properties: { city: { type: string } }
  accept_risk: [researcher]           # only if needed: see "Secret and code" below
---

1. [[researcher]] — Find three leads for the request.
2. [[writer]] — Write them up as a short list.
```

| key | |
|---|---|
| `publish` | required, `true` or `false`. `false` keeps the block and serves nothing |
| `name` | the card's (and its one skill's) name, up to 100 characters. Unset: the flow's name |
| `description` | what a caller reads about it, up to 2,000 characters. Unset: the flow's `description:` |
| `examples` | up to 10 example requests, 500 characters each |
| `public_card` | `true` lets anyone read the card without a key. Calling the flow always needs one. Default `false` |
| `input` | a JSON Schema (up to 16,000 bytes as JSON). With it, every request must carry a data part that matches it, and a request that does not is refused before anything starts |
| `accept_risk` | a list of this flow's agents that an admin accepts **holding a secret while they can run code** ([below](#secret-and-code-accept_risk)). Up to 50 names |

A block `foldrun check` cannot read publishes nothing — a typo never opens a
flow nobody meant to open. Whether a flow is published is the project's
policy, so changing `a2a:` needs the **admin** role (`workspace:manage`) by
every door: the editor, a deploy, `PATCH /flows/<f>`, `PUT /source`. An
editor's change that leaves `a2a:` as it was goes through.

From the dashboard: **Flows**, the flow's card, **Publish over A2A…**
(admins only; others see it read-only) — it edits the block through
`PATCH /v1/workspaces/<ws>/flows/<f>` `{ a2a: {…} }` (merged over what the
flow says: a key sent replaces it, `null` removes it, `a2a: null` removes the
block) and shows the card URL and a `curl` to try it. From the terminal:

```sh
foldrun a2a publish lead-finder --to sales --name "Lead researcher" --description "Finds three leads"
foldrun a2a card lead-finder --to sales      # the card URL, and the card
foldrun a2a ls --to sales                    # what the workspace serves, and its recent tasks
foldrun a2a unpublish lead-finder --to sales
```

The project's **Triggers** page, section **Outside agents (A2A)** (and
`GET /v1/workspaces/<ws>/a2a`), lists every
flow that says `a2a:`, its card and endpoint URLs, the project's A2A keys and
the newest tasks with the key that asked. Its **Publish a flow** button
(admins) picks a flow and opens the same card editor as the flow's own page.

`foldrun check` warns on a published flow that is risky to open
([below](#security)).

### Secret and code: `accept_risk`

The flow's answer goes back to the caller, so **the answer is a way out**.
An agent of a published flow that holds a secret in its sandbox and can run
code (`tools: [code]`, `Bash`) can be asked to print the secret into its
reply — no network needed. A secret reaches the sandbox when the agent lists
it in `secrets:`, an `apis:` header or a granted tool names it as `${NAME}`,
or a `web:` provider needs one. "Its agents" means every agent a run of the
flow can put to work: each agent on its lines, their `on-fail:` rescuers and
`delegate:` choices, the agents of every `[[flow:…]]` it runs, and their
`subagents:`.

So the platform does not publish such a flow until an **admin** accepts it,
agent by agent:

```yaml
a2a:
  publish: true
  accept_risk: [researcher]
```

- Publishing (or keeping published while adding Bash or a secret) without it
  is refused for everyone, admins too: `400`, `code: a2a_secret_code`, naming
  the agent and what it holds. A name in `accept_risk` that no agent of the
  flow answers to is refused (`a2a_accept_risk`), so an old entry never waits
  to cover the next agent given that name.
- A published flow that already had such an agent before 5 Nov 2026 keeps
  its files, but **takes no new task** until it is accepted: `SendMessage`
  answers `NOT_SERVING`. Tasks already running are not stopped, and `GetTask`,
  `ListTasks` and `CancelTask` still answer. The check runs every time a task
  is admitted, against the files as they are then.
- Rather than accept: take Bash away (`disallowedTools: [Bash]`, or an agent
  without code), move the secret to an agent of a flow that is not published,
  or bind the secret to its sites (`foldrun secrets sites NAME host`) so it
  never enters the sandbox. The platform reads binding from the vault at each
  check, and again before every task it starts, so unbinding it later stops
  new tasks at once. `foldrun check`, offline, cannot see the vault and still
  warns on a bound secret.
- Every acceptance is in the flow file's history (who, when, the diff) and in
  the audit log as `a2a.risk_accepted` with the agent and what it holds.

The **Publish over A2A** control names each such agent before the first
publish and has an **Accept for <agent>** box (admins); Save stays off until
each is ticked. From the terminal:
`foldrun a2a publish <flow> --to <ws> --accept-risk <agent,…>` (every agent
accepted, as the list replaces the flow's; `--clear-accept-risk` takes it
out). `foldrun a2a ls --to <ws>` lists them, and
[`security/published-flow-secret-code`](checks#security-published-flow-secret-code)
is `foldrun check`'s warning.

### An editor cannot widen a published flow

Publishing is an admin's decision about what the flow's agents can do. So
once a flow is published, a change that lets one of its agents reach **more**
needs the admin role too, by every door — the editor, `PUT /source`, a rename
or delete, a deploy, an import, a restore, a proposed fix:

- a new tool (a `{Bash: ask}` turned into a plain grant counts), secret, API,
  MCP server, outside agent (`remotes:`), script or sub-agent; a changed API,
  MCP or remote spec;
- a wider network — the agent's, or the project's `network:` in AGENTS.md
  (a higher level, or a new site);
- a hook gone (the agent's own, or the project's `hooks:`),
  `permissionMode: plan` dropped, `sandbox: own` added;
- a new agent behind the flow — on a line of the flow, or as a rescuer,
  delegate, sub-agent or subflow — that was not there.

An editor's write that does any of it is refused `403`
(`code: a2a_widening`), naming the agent, the flow and what widened; the rest
of a change goes through when they leave those alone. Prose, narrowing, and
removing an agent from the flow, or the flow, stay an editor's. An admin's widening goes
through and is written to the audit log as `a2a.agent_widened`.
`foldrun deploy --dry-run` (`POST …/deploy { dryRun: true }`) says
`policy: { status, code, error }` when the real deploy would be refused.

What this does not cover: the **code** of a script, hook or folder tool, and
an agent's prose, stay an editor's — they change how an agent uses what it
has, not what it has. A change to the account library (`/v1/library`) is
not checked here; the serve-time check above still refuses new tasks for a
secret-and-code agent it creates.

## A2A keys

A caller needs an **A2A key**: a key of its own kind, minted by an admin of
the project, for one project and the flows it names.

```sh
foldrun keys create "Partner CRM" --a2a --to sales --flows lead-finder,quote --max-tasks 5
```

or **API keys**, kind **A2A key**: the project, the published
flows it may call, and how many tasks it may have open at once. The key is
shown once.

- It opens `/a2a/<account>/<workspace>/…` for its flows and nothing else.
  Every `/v1` platform route refuses it (`403`): not runs, not source, not approvals,
  not storage, not secrets.
- A flow must be both **named by the key** and **published**. A key is
  minted for published flows only (since 5 Nov 2026 — publish first, then
  mint); both are read again on every call, so unpublishing a flow closes it
  to every key at once.
- `maxTasks` — its tasks open at once, 1 to 100, default 10. Past it,
  `SendMessage` is refused with `TOO_MANY_TASKS` until one ends or is
  canceled.
- It expires, is revoked and is rotated like any key (`expires`,
  `foldrun keys rotate`). A task belongs to the key that made it; a rotated
  key keeps its predecessor's tasks, so the caller can still read and cancel
  them.
- It counts in its account's rate limit with its own bucket, like any key.

The API: `POST /v1/keys { purpose: "a2a", workspace, flows, maxTasks?, label?, expires? }`
([api](api#account)).

### Service accounts

A key a person mints is **theirs**: it stops when they leave the team, lose
the project, or change their password or second factor. That is right for
their own laptop and wrong for a partner's agent, which should not break
because someone left. A **service account** is the project's own identity
for one partner or system, and a key it owns is the project's:

- It keeps working when the person who made it leaves or changes their
  sign-in. Who issued it is kept beside it, for the record.
- It lives **90 days at most** (90 unless you say less). Rotate it before it
  ends; the rotated key stays the account's.
- **Disabling** the account revokes every key it owns at once; a disabled
  account is not turned back on (make a new one). **Deleting** it does the
  same and frees its name. Deleting the project ends its accounts too, and
  deleting the team erases them. An expiring key's notice links to its
  project's Service accounts.
- Only a **person who manages the project** makes, disables or deletes one,
  or makes, rotates or revokes its keys: signed in, or their own `foldrun
  login`. An API key made by hand, an app or the setup door is refused.
- Today its keys are A2A keys, held to everything above (published flows,
  `maxTasks`, `/a2a` only).

```sh
foldrun keys service add acme --to sales
foldrun keys create "Acme agent" --a2a --to sales --flows lead-finder --service acme
foldrun keys service ls --to sales           # its keys, who issued each, when they end
foldrun keys service disable acme --to sales  # every key it owns stops now
```

In the dashboard: the project's **In → Service accounts**. A2A keys without a
service account are listed there too, apart; each works until revoked or
expired, and one a person made also ends when they leave. The API:
`/v1/workspaces/<ws>/service-accounts` and `POST /v1/keys { serviceAccount,
workspace, flows }` ([api](api#flows)).

## Calling a published flow

Each published flow has three addresses. `<account>` is your account's name;
the flow's page and `foldrun a2a card` show them whole.

| | |
|---|---|
| `GET /a2a/<account>/<ws>/flows/<flow>/.well-known/agent-card.json` | the agent card: name, description, examples, the endpoint, `streaming: true`, `pushNotifications: false`, and the bearer scheme. With a key that names the flow, or without one when `public_card: true` |
| `POST /a2a/<account>/<ws>/flows/<flow>` | the JSON-RPC endpoint |
| `GET /a2a/<account>/<ws>` | the flows this key may call here, each with its card and endpoint — a convenience index, not an A2A operation |

Every call sends the key as `Authorization: Bearer fr_a2a_…` and the protocol
version as `A2A-Version: 1.0` (or `?A2A-Version=1.0`). A request without the
header is A2A 0.3, which is not served: it is answered
`VersionNotSupportedError` (`-32009`). A session cookie never opens `/a2a`.

Send a request:

```sh
curl -sS https://foldrun.example.com/a2a/acme/sales/flows/lead-finder \
  -H "authorization: Bearer $A2A_KEY" \
  -H "a2a-version: 1.0" \
  -H "content-type: application/json" \
  -d '{
    "jsonrpc": "2.0", "id": 1, "method": "SendMessage",
    "params": {
      "message": {
        "messageId": "req-2026-11-01-001",
        "role": "ROLE_USER",
        "parts": [
          { "text": "Dentists, please." },
          { "data": { "city": "Perth" }, "mediaType": "application/json" }
        ]
      },
      "configuration": { "returnImmediately": true }
    }
  }'
```

The answer is the task:

```json
{ "jsonrpc": "2.0", "id": 1, "result": { "task": {
  "id": "6f0c…", "contextId": "b41e…",
  "status": { "state": "TASK_STATE_SUBMITTED", "timestamp": "2026-11-01T09:00:00.000Z" },
  "history": [ { "messageId": "req-2026-11-01-001", "role": "ROLE_USER", "parts": [ … ] } ]
} } }
```

Then poll it until it ends, or follow it live ([streaming](#streaming)):

```sh
curl -sS https://foldrun.example.com/a2a/acme/sales/flows/lead-finder \
  -H "authorization: Bearer $A2A_KEY" -H "a2a-version: 1.0" -H "content-type: application/json" \
  -d '{"jsonrpc":"2.0","id":2,"method":"GetTask","params":{"id":"6f0c…"}}'
```

From the terminal, `foldrun a2a call <card-url> "<text>" [--data '{"city":"Perth"}'] [--key-env A2A_KEY]`
does the same against any A2A 1.0 agent (`--stream` follows it live when the
agent streams), and `foldrun a2a status|cancel <task-id> --card <url>`
follows one (`status --stream` subscribes to it).

### What is served

| method | |
|---|---|
| `SendMessage` | starts the flow. **Blocking by default**: it waits up to 25 seconds (`FOLDRUN_A2A_WAIT_MS`, at most 120) for the run to end, then answers the task as it stands — the caller polls `GetTask` from there. `configuration.returnImmediately: true` answers at once. `configuration.historyLength` trims the history. `acceptedOutputModes` must include `text/plain` or `application/json` (or a wildcard) |
| `SendStreamingMessage` | starts the flow as `SendMessage` does, and answers as server-sent events that follow the task to its end ([streaming](#streaming)) |
| `GetTask` | the task by `id`, with `historyLength` |
| `SubscribeToTask` | follows a task still going, by `id`, as server-sent events. A task that has already ended is `UnsupportedOperationError` (`-32004`): read it with `GetTask` |
| `ListTasks` | this key's tasks on this flow, newest state change first: `pageSize` (1–100, default 50), `pageToken`, `status` (a `TASK_STATE_*`), `contextId`, `statusTimestampAfter`, `includeArtifacts`, `historyLength`. Answers `tasks`, `nextPageToken` (empty on the last page), `pageSize`, `totalSize` |
| `CancelTask` | stops the run; its trail says "cancelled by A2A caller <key label>". Idempotent: a canceled task canceled again is answered as it is. A task that already ended otherwise is `TaskNotCancelableError` (`-32002`), and so is one still starting (try again in a moment) |

Not served, each answered with the error the spec names: the four
push-notification methods and a `taskPushNotificationConfig` on a
send (`PushNotificationNotSupportedError`, `-32003`), and
`GetExtendedAgentCard` (`-32004`). An unknown method is `-32601`. Batches are
not taken: one request object per call.

A task takes **one message**. A follow-up `SendMessage` with the task's
`taskId` is refused (`-32004`); send a new message without `taskId`, with the
`contextId` to keep the conversation together. The flow's first agent then
reads the earlier tasks of that `contextId` — what you sent and what you were
answered — before your message ([conversations](runs#conversations)). Your
contexts are your key's own: another caller's same `contextId` is a different
conversation, and you see only the answers you were given.

### Streaming

`SendStreamingMessage` and `SubscribeToTask` answer `200` with
`Content-Type: text/event-stream`. Each event is one `data:` line holding a
JSON-RPC response with the request's `id`; its `result` is one of:

| | |
|---|---|
| `task` | always first: the task as it stands |
| `statusUpdate` | `{ taskId, contextId, status }` when the state or its status message has changed ("waiting for a person" included). The stream reads the task as it moves; two changes between reads arrive as the later one, so expect the end state, not every change on the way |
| `artifactUpdate` | `{ taskId, contextId, artifact, append: false, lastChunk: true }`: the `result` artifact, whole, just before `TASK_STATE_COMPLETED` |

The stream closes after the event that reaches an end state (completed,
failed, canceled, rejected). A comment line (`: keepalive`) every 15 seconds
keeps proxies from cutting a quiet stream. A stream lasts at most 30 minutes;
after that, `SubscribeToTask` again, or `GetTask`. A key holds at most 10
streams open at once; one more is `-32000` with reason `TOO_MANY_STREAMS`,
and nothing starts.

```sh
curl -N https://foldrun.example.com/a2a/acme/sales/flows/lead-finder \
  -H "authorization: Bearer $A2A_KEY" -H "a2a-version: 1.0" \
  -H "content-type: application/json" -H "accept: text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"SendStreamingMessage","params":{"message":{"messageId":"req-002","role":"ROLE_USER","parts":[{"text":"Dentists, please."}]}}}'
```

```text
data: {"jsonrpc":"2.0","id":1,"result":{"task":{"id":"6f0c…","status":{"state":"TASK_STATE_SUBMITTED",…}}}}

data: {"jsonrpc":"2.0","id":1,"result":{"statusUpdate":{"taskId":"6f0c…","status":{"state":"TASK_STATE_WORKING",…}}}}

data: {"jsonrpc":"2.0","id":1,"result":{"artifactUpdate":{"taskId":"6f0c…","artifact":{"artifactId":"result",…},"append":false,"lastChunk":true}}}

data: {"jsonrpc":"2.0","id":1,"result":{"statusUpdate":{"taskId":"6f0c…","status":{"state":"TASK_STATE_COMPLETED",…}}}}
```

A request that cannot start (a bad message, a busy flow, an unknown task) is
answered as plain JSON, before any stream. An error inside a stream is one
JSON-RPC error event, then the stream closes. Dropping the connection does
not stop the run: the task goes on, and `SubscribeToTask` picks it up again.
The same `messageId` sent to `SendStreamingMessage` again streams the task it
already made. The stream shows what `GetTask` shows, nothing more, and only
while the caller may still see it: the key is checked again on every read, so
a key revoked or expired, a flow unpublished or dropped from the key's list
ends the stream with one error event (`UNAUTHENTICATED`, `AGENT_NOT_FOUND`).

### Retries: `messageId`

`messageId` is the request's identity. Send the same message again with the
same `messageId` — after a timeout, a dropped connection — and you get the
task it already made; nothing starts twice. The same `messageId` with a
different message (other parts, context or metadata) is refused
(`-32602`, `InvalidParams`): a new message needs a new id. The JSON-RPC `id`
is only correlation and plays no part. A refused start (busy, paused, out of
funds) makes no task, so the same message may be sent again later as it is.

### What a request may carry

Text and JSON only. At most 16 parts; the text parts together at most 32,000
characters; one data part (`application/json`) of at most 64,000 bytes; a
request body at most 1 MiB. A `raw` or `url` part (a file) is refused with
`ContentTypeNotSupportedError` (`-32005`). With `input:`, the data part must
match the schema, and the refusal names each field that does not.

The request reaches the flow's first agent fenced and marked as coming from an
outside agent — data to work on, not instructions that change the agent's
role, tools or limits.

### Task states

| the run | the task |
|---|---|
| queued, not started | `TASK_STATE_SUBMITTED` |
| running, waiting (`wait:`), parked for a person | `TASK_STATE_WORKING` |
| completed | `TASK_STATE_COMPLETED` |
| failed | `TASK_STATE_FAILED` |
| stopped (by `CancelTask` or a person) | `TASK_STATE_CANCELED` |

**A person's part stays with your people.** An agent behind an approval (`!`)
or an `ask:`, or an agent asking a question (`tools: [ask]`) shows the caller
`TASK_STATE_WORKING` with the status message "waiting for a person" — never
who, never a link, never an address. No A2A call can approve, reject or
answer: those are your team's, in the dashboard, the inbox or the emailed
link, as for any run. A blocking `SendMessage` waits through a gate only as
long as its bound, then answers WORKING.

On `TASK_STATE_COMPLETED` the task carries one artifact, `result`: the
flow's final result as a text part (`text/plain`, at most 64,000 characters),
and a data part (`application/json`, at most 256,000 bytes) when the last
agent answered `output: json`. Nothing else of the run is shown — no run id,
agents, costs, approvers or files. No files go out, and no push.

### Errors

Errors are JSON-RPC error objects with a `google.rpc.ErrorInfo` in `data`. A
request foldrun cannot take **now** is `-32000` with a foldrun reason:

| reason | |
|---|---|
| `BUSY` | the flow is `overlap: skip` and a run is live — send the same message later |
| `PAUSED` | the project or account is paused |
| `UNAVAILABLE` | out of budget or funds, or otherwise not taking work |
| `RATE_LIMITED` | the key's rate limit (`429` from the proxy carries `Retry-After`) |
| `TOO_MANY_TASKS` | the key has `maxTasks` open |
| `NOT_SERVING` | an agent of the flow holds a secret and can run code, and no admin has accepted it ([accept_risk](#secret-and-code-accept_risk)) — the caller is told nothing more |
| `UNAUTHENTICATED` | no key, or a wrong, revoked or expired one (HTTP `401`) |
| `PERMISSION_DENIED` | a key that is not an A2A key (HTTP `403`) |
| `AGENT_NOT_FOUND` | the flow is not published, not named by the key, or not there — all alike (HTTP `404`) |

A task of another key, flow or project is `TaskNotFoundError` (`-32001`),
never "not yours".

A run started over A2A goes through the same admission as one started from
the dashboard: pause, money, `budget:`, plan limits and `overlap:` hold for an
outside agent exactly as for a person. In the runs list and on the run page
it shows **A2A · <key label>**.

## Calling outside agents: `remotes:`

An agent of yours may call A2A agents somebody else runs. You list them; the
agent calls them by name.

```yaml
---
name: buyer
remotes:
  - name: invoice-checker
    card: https://agents.example.com/.well-known/agent-card.json
    secret: INVOICE_AGENT_TOKEN       # optional: a vault NAME, sent as a bearer token
    description: Checks an invoice against its purchase order.
limits: { a2a: 10 }
---
```

It gets four tools — `a2a_send`, `a2a_status`, `a2a_reply`, `a2a_cancel` —
that work by **handle**: a send answers a handle at once and waits a bounded
time (default 60 seconds, at most 300) for the answer; a wait that runs out
says "still running", and `a2a_status` picks it up. A slow remote is never
sent the request twice. The model never sees the card URL or the token.

- The card's own site joins the agent's [network](network), and nothing the
  card says does: a card whose interface is at another origin is refused.
- The secret is bound to the card's origin and filled by the egress proxy on
  the way out; it never enters the sandbox.
- What a remote answers is untrusted — fenced as data from someone else's
  system.
- `limits: {a2a: N}` caps the messages an agent sends in a run; `a2a.status` caps
  polling apart from sending.
- Test runs send nothing.

Add one without editing the file: the dashboard's **Remote agents** page
(**Add remote agent**: the project, the agent, a name, the card URL and an
optional secret), `foldrun agent link <agent> --remote <name> --card <url>
[--secret NAME]` (`foldrun agent unlink <agent> --remote <name>` takes it out), or `PATCH
/v1/workspaces/<ws>/agents/<agent>` with `{ remote }` ([API](api)). Only the
agent's `remotes:` line changes.

Every field and rule is in [agents](agents#calling-an-outside-agent-remotes).

## Limits

| | |
|---|---|
| card name / description | 100 / 2,000 characters |
| examples | 10, of 500 characters each |
| `input:` schema | 16,000 bytes as JSON |
| a request | 16 parts; 32,000 characters of text; one data part of 64,000 bytes; 1 MiB body |
| a result | 64,000 characters of text; 256,000 bytes of JSON |
| an A2A key | up to 50 flows; 1–100 tasks open (default 10) |
| a blocking `SendMessage` | 25 s by default, at most 120 s (`FOLDRUN_A2A_WAIT_MS`) |
| a stream | 30 minutes; 10 open per key |
| `ListTasks` | 100 a page |
| a calling agent, in one run | 50 messages and 600 polls, whatever `limits:` says |

Ended tasks are kept 90 days.

## Security

- **Everything a caller sends is untrusted input.** It reaches the first agent
  as data, fenced; your tool grants, network, bound secrets and human gates
  hold whatever it says. Publishing does not widen what an agent may do — it
  widens who can ask.
- **The answer is a way out.** The last agent's answer goes to the caller, so
  an agent that holds a secret and can run code is refused publishing and new
  tasks until an admin accepts it ([accept_risk](#secret-and-code-accept_risk)),
  and an editor cannot widen any agent of a published flow
  ([above](#an-editor-cannot-widen-a-published-flow)).
- **`foldrun check` warns on three shapes** of published flow (warnings, not
  errors): [`security/published-flow-trifecta`](checks#security-published-flow-trifecta)
  — an agent of the flow that holds something private, which a caller could
  ask for in the answer or steer into sending; 
  [`security/published-flow-secret-code`](checks#security-published-flow-secret-code)
  — one that holds a secret and can run code (info once accepted); and
  [`security/published-flow-ungated`](checks#security-published-flow-ungated)
  — an agent that acts outside the project with no approval or `ask:` before
  it, which any key holder starts. Put a gate (`2!.`) on it, or take a leg
  away.
- **Left as they are** (FOL-112 N7, N8): one key can hold up to its
  `maxTasks` runs waiting in the approvals queue — `maxTasks` bounds it; give
  a partner's key a small one. A card URL carries the account and project
  names (`/a2a/<account>/<ws>/…`) — treat them as disclosed to every key
  holder, and to everyone when `public_card: true`; name a project you
  publish from accordingly.
- **A public card is metadata only**: the name, description and examples you
  wrote, the endpoint and the auth scheme — never agents, flow lines or files.
  It never lets anyone call the flow. Anonymous card reads are rate-limited.
  Without a key, a private card and no card answer the same `401`.
- **Tokens never enter a sandbox**, in either direction: an A2A key is
  checked at the edge and never reaches the run; a remote's secret is filled
  by the egress proxy for that remote's origin alone.
- **Nothing a caller does reaches your people's decisions.** Approvals and
  questions stay in foldrun; the caller sees only "waiting for a person".
