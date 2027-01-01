# Hooks

A hook is your own code at the points every agent passes through: before a
tool runs, after it ran, when the agent starts and when it ends. It can refuse
a call, rewrite it, add context, or rewrite the reply, and it does the same
thing on every model: Claude, or any other provider through the translator.
A **delivery hook** is your code at a flow's webhook, before any run exists
([Delivery hooks](#delivery-hooks)), and a **start hook** is asked before any
new run is made, at every door ([Start hooks](#start-hooks)). The
**platform's hooks** are asked where CloudAgent itself decides something: a
person approving a gate, a secret filled into a request, a site reached, a
message sent, a project deployed ([Platform hooks](#platform-hooks)).

```
projects/<name>/hooks/no-force-push/
  hook.md     when it runs
  run.mjs     what it does
library/hooks/<name>/        the same, shared by every workspace
```

## Turning one on

The shared header has four fields. `name` defaults to the file or folder
name, and `cloudagent check` warns if a declared name differs. `description`
says what it does and when to use it. When `owner` is unset, a project file
inherits the project’s owner, falling back to the organization’s owner. A shared
library file inherits the organization’s owner. `metadata` is a YAML map of your own
keys. File views and API responses can show it, and the runner ignores it.

```yaml
# agents/deployer/agent.md
hooks: [no-force-push]
```

`hooks:` in an agent's frontmatter turns hooks on for that agent. The same
key in a project's `AGENTS.md` turns them on for every agent in it, and in
the organization's `AGENTS.md` for every agent in every project. They run in
that order (organization, project, agent), each name once. A name is looked up
in the project's `hooks/` first, then the library's. A name that resolves
to nothing is a `cloudagent check` error, and an agent that names one is refused
rather than run without its hooks.

A hook the organization's `AGENTS.md` turns on cannot be replaced by a project's:
when the library has a hook of that name and the project's `hooks/` has one
too, runs and deploys of that project are refused with "rename the project's
hooks/<name>", and `cloudagent check` reports it. A deploy that removes the
project's copy goes through, and the organization's hook is still asked. A name the
organization turns on that only the project has still runs the project's hook.

## hook.md

```markdown
---
on: tool.before          # tool.before | tool.after | agent.before | agent.after | model.before | model.after
                         # subagent.before | subagent.after | memory.before | compaction.before
                         # webhook.before | run.before | run.after | failure.before
                         # approval.before | approval.after | secret.before | network.before
                         # notify.before | deploy.before | deploy.after | plugin
tool: Bash               # which tools; Write|Edit, mcp__*, a short name like web
timeout: 30              # seconds, 1-120 (30 for a hook that guards, 60 for one that watches)
can: [ask]               # tool.before or agent.before: it may ask a person (see Ask a person)
description: Refuses force pushes and skipped git hooks.
---

Why this hook exists, for the next person who reads it.
```

The dashboard's editor suggests these fields, and the values `on:` takes, as
you type in a `hook.md` (in `hooks/` and `library/hooks/`); `cloudagent check`
reads them from the same list.

| `on:` | when | it can |
|---|---|---|
| `tool.before` | before a tool runs | allow it, refuse it, rewrite its input, or ask a person ([`can: [ask]`](#ask-a-person)) |
| `tool.after` | after a tool ran | see the input and the result; leave a note on the trail |
| `agent.before` | before the model starts | add context to the task, refuse to let the agent start, or ask a person first ([`can: [ask]`](#ask-before-an-agent-starts)) |
| `agent.after` | after the reply | see it, or replace it |
| `webhook.before` | a webhook arrives, before any run (a flow's `hooks:`) | refuse it, answer the sender as it expects, start the run — see [Delivery hooks](#delivery-hooks) |
| `model.before` | before each of the agent's model calls | add context to the call, or refuse it, which ends the agent ([Model calls](#model-calls)) |
| `model.after` | after each model reply | see the reply (text, tool calls, usage); leave a note |
| `subagent.before` | the agent hands work to a sub-agent | add to the job, or refuse the hand-off ([Sub-agents](#sub-agents)) |
| `subagent.after` | the sub-agent's work comes back | see the job and what came back; leave a note |
| `memory.before` | the agent saves a lesson into `memory/` | rewrite what is saved, or refuse it ([Memory](#memory)) |
| `compaction.before` | a long conversation is about to be shortened | say what the summary must keep ([Compaction](#compaction)) |
| `run.before` | before any new run is made, at every door | allow it or refuse it — see [Start hooks](#start-hooks) |
| `run.after` | a run has ended, worked or failed | see how it ended; leave a note — see [Runner hooks](#runner-hooks) |
| `failure.before` | an agent failed, before its retry or rescue | stop the retry or the rescue — see [Runner hooks](#runner-hooks) |
| `approval.before` | a person decides a gate, before the decision stands | refuse it (a second approver, say), or add a note — see [Platform hooks](#platform-hooks) |
| `approval.after` | a person has decided a gate | see the decision; leave a note |
| `secret.before` | a secret is about to be filled into a request | refuse it, seeing the secret's name, the site, the method and the path — never its value |
| `network.before` | an agent's sandbox first reaches a site | refuse the site |
| `notify.before` | an alert or a `notify:` message is about to leave | refuse it, or rewrite its body |
| `deploy.before` | a deploy, an import of a whole project `.zip` or of a plugin, a restore, or a project replaced through the API, before it goes live (a skill import and single-file edits are not asked: each has its own checks) | refuse it, with words the deployer reads |
| `deploy.after` | a deploy is live | see what changed; leave a note |
| `plugin` | the events its `hooks.json` names | what the open Agent Plugins format allows: these hooks came in a plugin, and have programs of their own instead of a `run.mjs` ([Plugins](plugins#how-its-hooks-run)) |

## run.mjs

One self-contained ES module, using Node's built-ins only (no relative
imports), at most 100 KB. The event arrives as one JSON object on stdin, and
the answer is the last line of JSON the hook prints:

```js
let raw = "";
for await (const chunk of process.stdin) raw += chunk;
const event = JSON.parse(raw);
// { event: "tool.before", hook, run_id, step, agent, project,
//   tool: { name: "Bash", input: { command: "git push --force" } }, subagent? }

const cmd = String(event.tool?.input?.command ?? "");
if (/\bgit\s+push\b.*\s(--force|-f)(\s|$)/.test(cmd)) {
  console.log(JSON.stringify({ decision: "deny", reason: "force push — use --force-with-lease" }));
} else {
  console.log("{}");
}
```

A file guard should check the top-level `file_path` on both `Edit` and
`MultiEdit`. Every entry in `MultiEdit.edits` changes that same file.
A command guard should check `Bash.command` and also `BashJob.stdin` when
`action` is `"input"`.

| event | answer |
|---|---|
| `tool.before` | `{}` or `{"decision":"allow"}` lets it through; `{"decision":"deny","reason":"…"}` refuses it (the model reads the reason); `{"input":{…}}` replaces the tool's whole input; `{"decision":"ask","reason":"…"}` holds it for a person, only with `can: [ask]` ([Ask a person](#ask-a-person)) |
| `tool.after` | `{}`, or `{"note":"…"}` for the trail |
| `agent.before` | `{"context":"…"}` is added to the task; `{"decision":"deny","reason":"…"}` or exit 2 refuses to let the agent start; `{"decision":"ask","reason":"…"}` holds its start for a person, only with `can: [ask]` ([Ask before an agent starts](#ask-before-an-agent-starts)) |
| `agent.after` | `{"reply":"…"}` replaces the reply |
| `model.before`, `subagent.before` | `{"context":"…"}` is added to the call or to the job; `{"decision":"deny","reason":"…"}` or exit 2 refuses |
| `memory.before` | `{"content":"…"}` is saved in place of what the agent wrote; `{"decision":"deny","reason":"…"}` or exit 2 refuses the save |
| `compaction.before` | `{"context":"…"}`: what the summary must keep |
| `model.after`, `subagent.after` | `{}`, or `{"note":"…"}` for the trail |

Exit code 2 refuses too, with what the hook printed to stderr as the reason,
which is the convention most agent tools share.

## When a hook goes wrong

A hook that guards (`tool.before`, `agent.before`, `model.before`,
`subagent.before`, `memory.before`) and throws, times out, exits
with anything but 0 or 2, or answers with the wrong shape **refuses the
call**. A guard that crashes must not become an open door. A hook that
watches (`tool.after`, `agent.after`) and fails is recorded, and the agent goes
on, because what it was watching has already happened. `compaction.before`
is a watcher too: a failure is a line, and the conversation is shortened
anyway.

When several hooks match one call they run in order. The first refusal ends
it, and a rewrite is handed to the next hook, so the most restrictive answer
wins. An `ask` does not end the chain: the hooks after it still run and may
still refuse, and a refusal wins over the ask.

The whole chain has a time limit of its own, the sum of its hooks' timeouts
(plus the approval wait when one may ask). Past it the call is refused,
never let through.

## Ask a person

A `tool.before` hook may hand one call to a person instead of deciding it,
when its `hook.md` says `can: [ask]`:

```markdown
---
on: tool.before
tool: Bash
can: [ask]
description: Deploys to prod wait for a person.
---
```

```js
if (/\bdeploy\.sh\s+prod\b/.test(cmd)) {
  console.log(JSON.stringify({ decision: "ask", reason: "deploys to prod" }));
}
```

The agent stops at that call and waits. CloudAgent asks a person: the run page,
the approvals banner, the inbox and `cloudagent approvals` show the call (for
Bash, the command; for Write, the path and size) and the hook's reason.
Approving runs exactly the call that was asked about, once. Rejecting tells
the agent no, with the reason if one was given, and the agent carries on.
Nobody deciding in time is a no.

It is the same approval as a flow's `!` gate, with the same rules: a person
decides it (signed in, or their own `cloudagent login`; never a key made by
hand), the flow's `approvers:` list holds, and nobody approves a run they
started (they may still reject it). It is decided with
`POST /v1/projects/<ws>/runs/<id>/approve` and `{"decision", "gate": <id>}`
([API](api)), or `cloudagent approve <run-id> --gate <id>`. `…/answer` refuses
it: typed text never approves a call.

Where a hook may ask is visible before any run: the flow canvas marks every
agent that runs such a hook ("hook may ask for approval", the hook names on
hover), and `cloudagent flow show <flow>` prints `[hook may ask: …]` on those
lines. A hook reaches an agent from its own `hooks:`, the project's
AGENTS.md or the organization's, so a hook named once in AGENTS.md marks every
agent.

The difference is where it waits. A `!` gate parks the run before the agent
starts, with no sandbox, free while it waits. A `tool.before` ask comes while the agent
works, so its sandbox stays up and is billed while it waits, as for a
question an agent asks (`tools: [ask]`); the wait comes out of the same
allowance as those questions (30 minutes for each agent's work unless its
flow line says otherwise), and the agent's own clock stops while it waits. A
decision that can be made before the agent starts belongs in the flow as
`!`; an ask is for a decision that depends on the exact call.

The call and the hook's name the approval shows are what the agent's sandbox
reported, and the run page says so. Locally (`cloudagent run`), the terminal
asks, and only typing `approve` approves; with no terminal, or when the flow
names `approvers:`, nothing approves locally and the call is refused. A hook
without `can: [ask]` that answers `ask` refuses the call, and `cloudagent check`
refuses `can: [ask]` on any hook but a `tool.before` or `agent.before` one.

### Ask before an agent starts

An `agent.before` hook with `can: [ask]` may ask about the whole start instead
of one call:

```markdown
---
on: agent.before
can: [ask]
description: A send to more than 100 people waits for a person.
---
```

```js
if (recipients > 100) {
  console.log(JSON.stringify({ decision: "ask", reason: `goes to ${recipients} people` }));
}
```

The agent does not start: no model is called, its sandbox is given back, and
the run waits as at a flow's `!` gate, with nothing charged however long it
takes. (The seconds the hooks themselves ran are charged like any compute.)
The run page, the approvals banner, the inbox and `cloudagent approvals` show
which hooks ask and why. Approving starts the agent, in a new sandbox;
a note goes into its prompt. Rejecting fails the agent, without a retry or
its `on-fail:`, and `approve_within:` rejects it when nobody answers in time.

- **Who decides** is as above: a named person, never a key made by hand, the
  flow's `approvers:`, and nobody approves a run they started. Its id
  (`hg-…`) must be named: an unnamed decision, `all: true` or an emailed link
  is refused, and the mail about it carries no approve link.
- **One yes, one start.** The hooks run again when the agent starts, with
  `approved: {by, at}` in their event, and a hook that was approved does not
  hold it again, on a retry or after a restart either. It asks again in a
  loop's next round, in a re-run, and when the hook itself changed.
- **Several hooks asking** are one question; one answer covers them all. A
  hook that refuses, or fails, wins over any that ask.
- **In a parallel group or an `each:`** every agent held has its own
  question. The others finish first. An approved agent does not start while
  another held beside it still waits: they start together, once every one of
  them is answered.
- **Where nobody can wait, it is refused**: an `on-fail:` rescue, and a
  sub-agent with `sandbox: own`.
- **Locally** (`cloudagent run`) the terminal asks, and only typing `approve`
  approves. With no terminal, or when the flow names `approvers:`, it is
  rejected.

## What a hook can reach

No more than the agent. A hook runs inside the agent's own sandbox, as a
child of the agent's process, in its directory, with an environment stripped to `PATH`
and the locale: no model key, a home folder of its own, and no secrets but
the ones its `hook.md` lists in `secrets:` — names among the agent's own
(`secrets: [TWILIO_AUTH_TOKEN]`, which the agent must hold too). That is how
an `agent.before` hook checks a webhook's signature before the model reads a
word of it ([flows](flows#checking-any-senders-signature)). Its
code is read when the agent starts, so an agent that edits `run.mjs` while
it works changes nothing that runs, and a sandbox never writes `hooks/` back.

A rewritten tool call goes through the same checks as the original (the
shell and path confinement, the agent's granted tools, its sub-agents), so a
hook can narrow what an agent does but never widen it.

## What a hook does not see

Tools the model provider runs on its own side never pass CloudAgent's dispatch.
With `web: {search: anthropic}` (or another provider's search) the search
runs at the provider, and a `tool.before` hook
cannot refuse or rewrite it. CloudAgent's own `web` tool, the default, goes
through hooks like every other tool. `cloudagent check` warns when an agent with
a `tool.before` hook uses a provider's own search.

## On the run page

Every refusal, rewrite, ask, added context and failure is a line on the agent's
trail (`hook no-force-push denied Bash: force push — use --force-with-lease`)
and a badge on the run page. The project's Hooks page lists its hooks and
what each one refused or rewrote lately.

## Trying one

```sh
cloudagent hook add no-force-push --on tool.before --tool Bash
cloudagent hook test no-force-push --event '{"tool":{"name":"Bash","input":{"command":"git push -f"}}}'
cloudagent check
```

`cloudagent hook test` runs the hook on your machine exactly as an agent runs it.
`POST /v1/projects/<ws>/hooks/<name>/test` does the same on the platform
(see [API](api)). A delivery hook's event is a request — `{"method": "POST",
"url": "…", "headers": {…}, "body": "…", "secrets": {"NAME": "test value"}}`
— and its Test runs in the same engine on your machine, in the dashboard and
on the platform.

## Delivery hooks

A delivery hook runs at a flow's webhook, before any run exists. CloudAgent
has no rule per sender — no Twilio, no Meta, no Shopify inside it. Whatever a
sender needs at the door, you write once as a delivery hook:

- **a signature check** in the sender's own scheme;
- **a URL check**: a sender that verifies the URL with a GET and expects its
  challenge back (the GET reaches the flow only through a delivery hook);
- **the reply the sender expects** at once (XML, a JSON body, a status);
- **which deliveries start a run**, by anything in the request — a header,
  a form field — and what the run is handed.

```yaml
# flows/inbound-sms.md
---
trigger: webhook
hooks: [twilio-signature]
---
```

```markdown
---
on: webhook.before
secrets: [TWILIO_AUTH_TOKEN]     # from the vault, handed to it as req.secrets
timeout: 1                       # seconds, 1 to 3 (default 1)
---
```

```js
// hooks/twilio-signature/run.mjs
export default function (req, platform) {
  // Twilio: base64 HMAC-SHA1 of the URL, then every form field sorted by name, as name+value
  const fields = [...(req.formPairs ?? [])].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const signed = req.url + fields.map(([k, v]) => k + v).join("");
  const want = platform.hmac("sha1", req.secrets.TWILIO_AUTH_TOKEN, signed, "base64");
  if (!platform.equal(want, req.headers["x-twilio-signature"])) return { refuse: "bad signature", status: 403 };
  return {
    start: true,
    respond: { headers: { "content-type": "text/xml" }, body: "<Response/>" },
  };
}
```

A URL check that echoes a challenge, and starts nothing:

```js
export default function (req) {
  if (req.method === "GET") {
    if (req.query["hub.verify_token"] !== req.secrets.VERIFY_TOKEN) return { refuse: "wrong verify token", status: 403 };
    return { respond: { body: req.query["hub.challenge"] ?? "" } };
  }
  return { start: true };
}
```

### What it reads

`run.mjs` exports one function, `(req, platform)`, that answers at once.

| `req.` | |
|---|---|
| `method` | `GET` or `POST` |
| `url` | the public URL the sender called, query string included (the hook's `?token=` too — a sender that signs the URL signs it as given) |
| `path`, `query` | the path, and each query parameter's first value |
| `headers` | the sender's headers, lower case; CloudAgent's own (`x-foldrun-*`), cookies and an `Authorization` carrying the hook token are left out |
| `body` | the body as text; `bodyBase64` holds the exact bytes when they are not UTF-8 |
| `formPairs`, `form` | a form-encoded body: every field in order, and each name's first value; `null` otherwise |
| `json` | a JSON body, parsed; `null` otherwise |
| `secrets` | the secrets its `hook.md` lists, by name |

| `platform.` | |
|---|---|
| `hmac(alg, key, data, encoding)` | `alg` sha1, sha256 or sha512; `key` and `data` a string, `{base64: "…"}` or `{hex: "…"}`; `encoding` hex (default), base64 or base64url |
| `hash(alg, data, encoding)` | the same, unkeyed |
| `equal(a, b)` | compare two strings in constant time — use it for every signature |
| `toBase64(s)`, `fromBase64(s)` | text to base64 and back |
| `now()` | the time, in whole seconds (for a timestamp window) |

`console.log` lines show in a Test.

### What it answers

| answer | the sender hears | a run |
|---|---|---|
| `{ start: true }` | CloudAgent's own `{ ok, runId }` | starts |
| `{ refuse: "why", status: 403 }` | that status (400–499; 401 unsaid) and the reason | none |
| `{ respond: { status, headers, body } }` | exactly that | none |
| `{ respond: {…}, start: true }` | exactly that | starts |

`input: "…"` beside `start` hands the run that text in place of the body.
A reply's `status` is 200–299 or 400–599; its `content-type` is one of
`text/plain`, `application/json`, `application/xml`, `text/xml` and
`application/x-www-form-urlencoded`, never a page; other headers are your
own `x-…` ones (never a proxy's or the platform's: `x-accel-*`, `x-sendfile`, `x-forwarded-*`, `x-middleware-*` and the like are refused), printable ASCII, at most 20. A 204 or 205 carries no body. A body that is an object is sent as JSON; at most 64 KB.
`nosniff`, `no-store` and a sandboxing `Content-Security-Policy` are added
to every reply.

Several hooks run in the order the flow names them: the first refusal ends
it, the first reply is the one sent, and the run starts only when every hook
said `start`. A delivery that becomes no run because of `filter:`,
idempotency or a throttle still gets its hook's reply. The delivery log
(`cloudagent triggers`) shows `hook-refused` and `answered` beside `accepted`.

### Where it runs

On CloudAgent's servers, in a JavaScript engine compiled to WebAssembly, on a
thread of its own that is thrown away after each delivery. It has no
filesystem, no network, no `process`, no `import` of anything, at most 64 MB
and its timeout (one second unless `timeout:` says up to three). A hook that
throws, runs out of time or memory, or answers anything else **refuses the
delivery**: a broken guard is not an open door. So does a name in `hooks:`
that resolves to nothing, or to an agent hook. A start hook named there is
not a delivery hook: it is asked where the run is made
([Start hooks](#start-hooks)), and a flow whose `hooks:` name only start
hooks has no delivery hooks (a GET to it is still `405`).

A flow with delivery hooks takes a body of at most 5 MB (`413` past it) and
300 deliveries a minute (`429`). An organization runs at most two delivery hooks
at once on a server, so one organization's slow hook never takes another's turn;
past that the sender is told `503` with `Retry-After`, which senders retry.
A GET skips the flow's `signature:` (there is no body to sign) and goes
straight to its hooks. Text a hook throws is kept in the delivery log with
the values of its secrets blanked out.

`secrets:` are read from the vault for each delivery. A secret bound to
sites is never handed to a delivery hook (its promise is that it reaches
those sites alone, and a hook's reply goes to whoever called), nor is the
platform's mail sender or a structured secret (an OAuth grant, a file, SSH):
store the signing key under its own name. A Test never reads the vault:
it uses the values you type into the sample's `secrets`.

## Start hooks

A hook with `on: run.before` is asked before **any new run** is made, whatever
door it comes through: the REST API (the dashboard and the CLI use it), an
AI app over MCP, the run socket, an outside agent over A2A, a webhook, an
email, and a WebSocket or event stream the platform holds for a flow. A
re-run asks too, one run or many (`…/runs/bulk`, each item its own answer).
So do the runs nobody starts by hand: a schedule's fire (`trigger:
schedule` and `once`), a watched page that changed, a flow chained on a run
that ended, files landing under a storage flow's `path:`, and each case of an
eval. It answers `{ allow: true }` and the run is made, or `{ refuse: "why" }`
and nothing is: no run, no charge, and the caller hears your sentence.

Turn one on by naming it in `hooks:`, the same list agent hooks use:

| named in | asked before |
|---|---|
| the organization's `AGENTS.md` | every new run in every project |
| a project's `AGENTS.md` | every new run in that project |
| a flow's frontmatter | each new run of that flow, whatever its `trigger:` |
| an agent's `agent.md` | each direct run of that agent (`POST …/agents/<agent>/run`, `cloudagent agent run`) |

Every one that applies is asked, in that order, each name once; the first
refusal ends it. A name that resolves to nothing, or to a hook that does not
parse, **refuses the start** rather than let it through unchecked. In the
lists an agent reads, a start hook is not an agent hook: it never runs
inside an agent's sandbox, and it does not stop an agent's answer being reused.

```markdown
---
on: run.before
timeout: 1            # seconds, 1 to 3 (and 3 for every start hook together)
description: Only the partner's service account may start runs over A2A.
---
```

```js
// hooks/a2a-partner-only/run.mjs
export default function (start) {
  if (start.door === "a2a" && start.caller.serviceAccount !== "sa_partner") {
    return { refuse: "this flow takes A2A work from our partner only" };
  }
  return { allow: true };
}
```

### What it reads

| field | |
|---|---|
| `door` | `rest`, `mcp`, `socket` (the run socket), `a2a`, `webhook`, `email`, `stream` (a WebSocket or event stream the platform holds); for the runs nobody starts by hand, `schedule` (a schedule's fire or a `once`), `watch` (a watched page that changed), `flow` (a flow chained on a run that ended), `storage` (files under a storage flow's `path:`), `eval` (one case of an eval) |
| `account`, `project` | where the run would be made |
| `target` | `{ kind: "flow" \| "agent", name }` |
| `caller` | `{ kind, id?, email?, label?, serviceAccount? }`, as the door authenticated it: `person` (signed in, or their own `cloudagent login` key), `api-key`, `app` (an OAuth app or an MCP connection), `service-account` or `a2a-key` (an A2A key, owned by a service account or by a person), `flow-token` (a webhook's or inbox's token: no person), `unattributed` (a debounced burst, a message on a held stream, or a run nobody starts by hand: a schedule, a watch, a chained or storage run, an eval case) |
| `task` | what the run is told, at most 16 KB; `taskTruncated: true` when it was cut. A webhook's task is its body as the run sees it (after a delivery hook's `input:`); an email's is the message; an A2A task's is its text and data; a watch's is the page; a chained run's is the run it follows (its id, flow, status and result); a storage run's is a `by:` line (who wrote them) and the `storage/…` paths that landed, one per line — paths, never the files' contents; an eval case's is the case's task; a schedule's is empty |
| `inputs` | the storage paths the run is handed |
| `test` | a test run. An eval case is one unless the eval or its flow says `live: true` (a comparison always is), so a rule like "not at weekends" can let test runs through with `if (start.test) return { allow: true }` |
| `customer` | the end customer named, when there is one |
| `rerunOf`, `from` | a re-run: the run it repeats, and the agent it starts from |
| `collapsed` | a debounced burst: how many deliveries it holds |

The email's From line is in its `task`, never in `caller`: anyone can write
any From line.

### When it is asked, and when not

- **After the door's own checks** (who is calling, may they, which flow or
  agent) and **before the run exists**. A start the door refuses anyway
  (a bad key, a flow that does not exist, a filter that does not match) never
  reaches it.
- **Once per start.** A retry of a start already made is answered with its
  run before any start hook is asked: the same `Idempotency-Key` or
  `request` id, an A2A `messageId` already served, a webhook or email
  delivery the flow's `idempotency:` has seen. A start a hook **refused** is
  not kept for its key: the same key may try again, and the hooks are asked
  again.
- **A debounced burst** (a webhook's, an email's, a stream's, a watch's, a
  chained or a storage flow's) is asked once, when it fires, with the
  burst's last task and how many it collapsed (`collapsed`). With two or
  more, the task is the last delivery's body followed by a blank line and a
  note, `(N events collapsed by debounce: Ss)`, so a hook that parses it as
  JSON reads up to that note or uses `collapsed`; a refusal lets the burst go
  (nobody is waiting on the line), busy tries it again on the next minute.
  A burst whose door checks changed by a deploy since it was held (which
  hooks are start hooks, a delivery hook's code) is dropped, and its trigger
  log says why ([flows](flows.md)).
- **A run nobody starts by hand** (a schedule, a watch, a chained or storage
  run) that a hook refuses, or that fails or runs out of time, is not made:
  that fire or change is in the flow's trigger history (Triggers) and in the
  audit log as `run.start_refused`; it is not asked again and opens no issue.
  When the hooks are too busy to be asked (the engine is full, or the minute
  has spent its time on hooks), a schedule's fire or a page's change is
  asked again on the next minute for up to five minutes, then written down
  as not started; a chained or storage run is asked again three times over a
  few seconds. The minute's other flows are never held up by it.
- **An eval case** is asked as its own run, door `eval`, with the flow or
  agent it runs and its `test`. Refused, the case is not run and says why;
  the rest of the eval goes on.
- **Not asked:** a flow run inline inside another (`[[flow:x]]`: it is part
  of that run), a run going on after an approval or a wait (the same run),
  reads and streams, `/v1/messages`, and turns of the project's shared coding
  agent.

### What the caller hears

| door | refused | busy (too many hooks running) |
|---|---|---|
| REST, MCP, the run socket | `403` `{ "code": "start_refused", "error": "refused by the start hook <name>: <why> — nothing was started" }` | `503` `start_hooks_busy`, `Retry-After` |
| A2A | a JSON-RPC error, reason `PERMISSION_DENIED`, with the same sentence | reason `BUSY` |
| webhook, email | `403` with the sentence; the delivery log says `hook-refused` | `503`, `Retry-After` |
| bulk re-run | that item `ok: false`, `code: "start_refused"` | `code: "start_hooks_busy"` |
| schedule, watch, chained or storage run | not made; the trigger history and the audit log say why | asked again (above) |
| eval case | the case is not run: `not run — refused by …` | the case is not run: `not run — too many … hooks` |

A hook that throws, runs out of time or answers anything else refuses with
`it failed (…)` in place of a reason. Every refusal is in the organization's audit
log as `run.start_refused` (door, target, hook, reason).

### Where it runs

Where delivery hooks run: on CloudAgent's servers, in the sandboxed JavaScript
engine, with no filesystem, no network, no `process`, no `import` and **no
secrets** (`secrets:` on a start hook is refused). One second each unless
`timeout:` says up to three, and three seconds for all of a start's hooks
together. It shares an organization's share of the engine with its delivery
hooks; past it the caller is told busy, never refused.

`cloudagent hook add <name> --on start` makes one; `cloudagent hook test <name>`
runs it here on a sample start (`--event` for your own), and the dashboard's
Test on the Hooks page does the same on the server.

## Model calls

A `model.before` hook is asked before each of the agent's own model calls:
the first one, after `agent.before` (`call: 1` and the `prompt`), and each one
after a batch of tool results (`call`, and `after_tools`, the tools that just
ran). Its `context` goes with the prompt or with the results; a refusal ends
the agent, failed, before the call is sent, with the reason on the trail. A
`model.after` hook sees each reply once, all its parts together: `call`,
`model`, `stop_reason`, `text`, `tool_calls` and `usage`.

A sub-agent's own model calls are not the agent's: they are not asked about.
A `run:` command calls no model, so neither event comes.

## Sub-agents

A `subagent.before` hook is asked when the agent hands work to one of its
`subagents:` — in its own context, or in a sandbox of its own (`sandbox:
own`). It reads `delegation: { agent, task, sandbox }`; its `context` is added
to the job the sub-agent is given, and a refusal means the sub-agent never
starts (the agent reads the reason). `subagent.after` reads the same
`delegation` and the `result` that came back.

## Memory

A `memory.before` hook is asked when the agent saves into its `memory/`
folder or the project's (`project/memory/`) with Write, Edit, MultiEdit or
NotebookEdit. For each file it receives `memory: { path, tool, content }`
(with `old_string` and `new_string` on an edit). The event uses
`project/memory/…` for writes to shared memory with either path spelling.
The hook may refuse the save or answer
`{"content":"…"}` to have other text saved instead (an edit's new text). It
runs before your `tool.before` hooks, which then see the call as it left it,
and a rewrite is held to the same folders as any other write. A shell
command that writes into `memory/` is not seen here: guard it with a
`tool.before` hook on `Bash`.

## Compaction

A `compaction.before` hook is asked before a long conversation is shortened
into a summary, with `trigger` (`auto`, or `manual` when someone asked). It
watches: its `context` is what the summary must keep, and CloudAgent's own model
loop (cloudagent, and agents that run on it) adds it to what the summarising model
is told. An agent on Claude's loop summarises by its own rules; the trail
says so, and the hook's answer is there to read.

## Runner hooks

`run.after` and `failure.before` hooks are the runner's, not the agent's:
like [start hooks](#start-hooks) they run on CloudAgent's servers in the
sandboxed JavaScript engine (no filesystem, no network, no `process`, no
`import`, **no secrets**), one second each unless `timeout:` says up to
three, and are written as a function:

```js
// hooks/no-retry-on-401/run.mjs (on: failure.before)
export default function (failure) {
  if (/\b401\b|unauthori[sz]ed/i.test(failure.error)) {
    return { refuse: "a 401 does not mend itself — fix the key, then rerun" };
  }
  return {};
}
```

They are named in `hooks:` in the organization's or the project's `AGENTS.md`, or
in a flow's frontmatter (an agent's own, for a direct run of it); a
`failure.before` hook named in the failing agent's own `hooks:` is asked
too. In an agent's list they never run inside its sandbox.

**`run.after`** is asked once a run has ended, worked or failed, stopped or
not. It reads `account`, `project`, `run_id`, `target`, `status`, `stopped`,
`test`, `summary`, `startedAt`, `finishedAt`, `costUsd` and `agents` (each
`{ agent, status, attempts }`), and may answer `{"note":"…"}` for the trail.
It never changes how the run ended; one that fails is a line on the trail.
A run that parks for a person or a wait is not ended: it is asked when the
run really ends.

**`failure.before`** is asked when an agent failed and is about to be tried
again (`next: "retry"`) or handed to its `on-fail:` agent (`next: "rescue"`,
`rescuer`). It reads `agent`, `attempt`, `attempts`, `error` and the run's
`account`, `project`, `run_id`, `target` and `test`. `{}` or `{"allow":true}`
lets it go ahead; `{"refuse":"why"}` stops it, and the trail says which hook
and why. A hook that fails lets the retry or rescue go ahead: it is a line on
the trail, never a stop.

The dashboard's Test on the Hooks page runs either one on a sample, in the
same engine.

## Platform hooks

Seven hooks are asked where CloudAgent itself decides something, not inside an
agent. Like [runner hooks](#runner-hooks) they run on CloudAgent's servers in
the sandboxed JavaScript engine (no filesystem, no network, no `process`, no
`import`, **no secrets**: `secrets:` in their `hook.md` is refused), one
second each unless `timeout:` says up to three, and are written as a
function that is handed what is being decided:

```js
// hooks/two-people/run.mjs (on: approval.before)
export default function (what) {
  if (what.decision === "approve" && what.by.email === what.startedBy) {
    return { refuse: "a second person approves what you started" };
  }
  return {};
}
```

Every `.before` hook answers `{}` to let it go ahead or `{"refuse":"why"}`
to stop it; the first refusal ends the list. `{"note":"…"}` is written where
the hook's lines go (below). A `.before` hook that throws, times out, or
answers anything else stops what it guards, except where a row below says
otherwise. An `.after` hook only watches: it answers `{}` or a note, and
what it answers changes nothing.

| hook | asked | named in | handed | it may |
|---|---|---|---|---|
| `approval.before` | a person approves or rejects a `!` gate, answers an `ask:` or an agent's question, decides a call a hook held ([Ask a person](#ask-a-person)), or raises a budget | `AGENTS.md` (organization, project), the flow, the waiting agent | `account`, `project`, `run_id`, `target`, `gate` (`kind`: approve, ask, question, hook, budget; `agent`, `at`, `id`, `question`, `tool`), `decision` (approve, reject, answer), `by` (`email`, `role`, `via`), `startedBy`, `note`, `answer`, `raise`, `test` | refuse an approval or an answer: the person is told why and nothing changes. A rejection always stands: a hook that fails, or one that cannot be read, never keeps a run waiting that a person has rejected |
| `approval.after` | after the decision stands | the same | the same | note |
| `secret.before` | the egress proxy is about to fill one of your secrets into a request (a secret bound to sites, `${NAME}`) | the same as `network.before` | `secret` (the **name** only), `host`, `method`, `path` (no query), and the run's `account`, `project`, `run_id`, `agent`, `target`, `test` | refuse: the request is refused (403) with your words |
| `network.before` | an agent's sandbox reaches a site through the egress proxy, after `network:` allowed it | `AGENTS.md`, the flow, the agent | `host`, `port`, and the run's fields as above | refuse the site |
| `notify.before` | a `notify:` webhook or email, or an alert (a failed or stuck run, a trigger that stopped), is about to leave | `AGENTS.md`, the flow; an agent's, for its own runs only | `kind` (run, alert), `status`, `channel` (webhook, email), `to` (the webhook's site, or the address), `run_id`, `flow`, `body`, `test`, `account`, `project` | refuse it (it is not sent), or answer `{"body":{…}}` to send that body instead. An approval request's signed links are never handed to it, and it cannot place them: it reads the message without them, and CloudAgent adds them after it, in their own places (the end of an email, the link fields of a webhook body), whatever the hook wrote |
| `deploy.before` | a deploy, an import of a whole project `.zip` or of a plugin, a restore, or a project replaced through the API; a skill import and single-file edits are not asked (each has its own checks) | `AGENTS.md` (organization, project) only | `door` (deploy, import, restore), `by` (`name`, `role`, `person`), `commit`, `isNew`, `files` (`added`, `updated`, `removed`, at most 500 paths each, `truncated`) | refuse: nothing is deployed; the deployer reads the hook's words |
| `deploy.after` | the deploy is live | `AGENTS.md` (organization, project) only | the same | note: it comes back in the deploy's answer and in the audit log |

**How often.** `network.before` is asked once per site for each attempt of
an agent, and `secret.before` once per secret, site and method; the answer
is kept for the rest of that attempt, so a hook costs a few milliseconds per
site, not per request. `approval.*`, `notify.before` and `deploy.*` are
asked once per decision, message and deploy.

**Where the lines go.** `approval.*` notes are lines on the run, under the
agent that waits; for a call a hook held or an agent's question, the
`approval.after` notes come back in the answer to the person who decided
(the agent may already be on its way). `secret.before` and `network.before` lines are on the
agent's trail. A `notify.before` line for a run's message is on the run;
for an alert it is in the organization's logs. `deploy.*` lines come back in the
deploy's answer.

**What a deploy cannot do to its own guard.** `deploy.before` reads the
hooks of the copy that is live now, never the copy being deployed, so a
deploy cannot switch off the hook that judges it. A `deploy.before` hook
that fails holds every deploy, except one that changes that hook's own
folder (`hooks/<name>/`): that deploy goes ahead, and its answer says so,
which is how a broken one is mended. A `hooks:` list that cannot be read,
or names a hook that is not there, holds every deploy too, except one that
changes `AGENTS.md` or that hook's folder; the organization's `AGENTS.md` is
never mended by a project's deploy. `cloudagent deploy` to a folder on your
own computer asks the same hooks. Saving one file in the dashboard's
editor is an edit, not a deploy, and asks no `deploy.*` hook.

**What they do not see.** `secret.before` and `network.before` are asked
by the egress proxy: a run on your own computer with `cloudagent run` asks
neither, and says so on the trail. On a hosted install an agent they guard
does not start unless the proxy is its only way out: with `network.before`
its sandbox is walled to the proxy whatever its `network:` level, and its
browser is CloudAgent's own, inside that wall (a vendor's browser is refused);
with `secret.before` none of its secrets is put in the sandbox, even for
`bash` or a script tool. Bind each secret to its sites (`cloudagent secrets
sites NAME host`) and send `${NAME}`: the proxy fills it, after asking.
`notify.before` guards `notify:` and the platform's alerts, not the
organization's webhook subscriptions (the organization's Outgoing webhooks page). A gate that ends
without a person (its wait ran out, an event arrived) asks no `approval.*`
hook.

`cloudagent hook test <name>` and the dashboard's Test on the Hooks page run
any of them on a sample, in the same engine.

## Two in the library to copy

- **no-force-push** refuses `git push --force` or `-f` (allowing
  `--force-with-lease`), and `--no-verify` or `SKIP_HOOKS=1`.
- **external-write-log**: when the shell calls `curl` to change something on
  an outside service (POST, PUT, PATCH, DELETE), it writes a line on the
  trail.
