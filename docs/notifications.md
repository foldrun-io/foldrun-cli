# Notifications

An agent that runs while the laptop is closed needs a way to say "I
finished", "I failed", and above all "I am waiting for you". A run parked at
an approval nobody hears about is a run that never happens. Notifications are
one destination — an email address or a webhook URL — declared once in
`AGENTS.md`, and a short list of the events that should reach it.

## Declaring one

```yaml
notify:
  email: ops@example.com
  events: [failed, awaiting-approval, completed]
```

or, for people who live in a channel rather than an inbox:

```yaml
notify:
  url: ${SLACK_WEBHOOK_URL}        # a secret name, or a literal URL
  events: [failed, awaiting-approval]
```

A bare string is whichever destination it looks like: `notify: ops@example.com`.

`${NAME}` is filled from the vault, the project's first and then the
organization's, as for an agent. A secret [bound to sites](secrets#bound-to-sites)
is filled only when the URL's host is one of them — bind `SLACK_WEBHOOK_URL`
to `hooks.slack.com` and it goes there and nowhere else; named in a URL to
any other host, nothing is sent and the delivery log says which secret
stopped it. A URL that carries a secret follows a redirect only within its
own origin.

A webhook can also be signed, so the receiver can tell a real notification
from anyone who learned the URL:

```yaml
notify:
  url: ${OPS_WEBHOOK_URL}
  signing_secret: OPS_WEBHOOK_SIGNING_KEY   # a secret NAME, never its value
```

Every delivery then carries `x-foldrun-timestamp` and
`x-foldrun-signature: sha256=<hex>`, the hex HMAC-SHA256 of
`"<timestamp>.<body>"` keyed by that secret. The timestamp is inside the
signed string, so a captured delivery cannot be replayed later with a fresh
one. Beside it, `x-signature` is the plain HMAC of the body — the scheme an
inbound `signature: hmac` flow verifies — so one foldrun install can notify
another's webhook flow and be accepted. Name no secret and nothing is
signed, which is what every existing destination keeps doing. How to check
it is under [Verifying a delivery](#verifying-a-delivery).

A question an agent asks while it works (`tools: [ask]`) goes out as
`awaiting-approval`, as a gate does, and its webhook body also carries
`reason: "question"` and `question: { text, options, agent }`, so a receiver
can tell the two apart and show the question. `events: [asking]` subscribes
to questions alone, without the gates.

A call a `tool.before` hook holds for a person ([hooks](hooks#ask-a-person))
goes out as `awaiting-approval` too, with `reason: "hook-approval"`, `gate`
(the id to decide it with) and `approval: { tool, hooks, agent }`. It is a
gate, not a question: `events: [asking]` does not receive it.

The default events are `failed` and `awaiting-approval`. `completed` is
opt-in on purpose: a schedule that works is the quiet kind of good news, and
a channel that pings on every success gets muted — which un-pings the
failures too. Turn it on when the run's headline is the thing you want to
read each morning, which for a scheduled desk it usually is.

Even with `completed` on, an eval case (`eval:<name>`) or an adhoc
single-agent run (`adhoc:<agent>`) completing sends nothing: the person who
started it is watching it, and a desk that emailed every test would bury
its weekly verdict. A test that fails, or parks at a gate, still sends.

## With no `notify:` at all

When a project's `notify:` would tell nobody about a failure, foldrun mails
the flow's owner: its `owner:` when that is an email address, else the
project's, else the organization's, else the organization owner's sign-in
address. One mail comes at the first automatic run that fails since the flow
last worked, and one more if a flow that has never completed is switched off
or is waiting for a secret. It names the step, says why in one line and links
to the run, never one mail per run. It is `run-alerts` mail, so its
unsubscribe link and your [mail preferences](#choosing-what-mail-you-get) stop it. A
`notify:` whose `events:` leave out `failed` tells nobody about failures, so
this mail still comes.

## `blocked` — a run that finished but did nothing

Every desk's last agent ends on a verdict word: `GOOD`, `BAD`, `QUIET` or
`BLOCKED`. The platform reads that word from the run's summary and records it
beside the status. A run can be `completed` — every agent ran, nothing
crashed — and still be `BLOCKED`: the publisher checked, saw something
wrong, and refused to push. That is a success of the machine and a failure
of the work, and a green tick hid it.

So a completed run whose verdict is `BLOCKED` is sent as its own event,
`blocked`, with the headline `⛔ <flow> blocked` and `verdict: "BLOCKED"`
in the body. **It follows `failed`**, like the alerts below: a destination
that hears about failures hears about it, and a `completed`-only list does
not. Name `blocked` alone to hear only those. Every run notification's body
carries `verdict` — `GOOD`, `BAD`, `QUIET`, `BLOCKED`, or `null` when the
summary leads with none.

## The three that are about nothing happening

`failed`, `completed`, `blocked` and `awaiting-approval` are all about a run. The
events below are about a run that **did not** happen, or has not finished,
which is the class of failure that otherwise reaches nobody:

| event | sent when |
|---|---|
| `quarantined` | a flow has stopped firing: its `disable_after:` tripped, or it has never completed and keeps failing the same way or lacks a secret |
| `sla` | a run has passed its flow's `sla:` and is still going |
| `budget` | a project has spent 80%, then 95%, of its `budget:` for the window — today, this week or this month |
| `security` | the daily rescan found a security finding that was not there before — see [Checks](checks#online-checks-and-the-daily-rescan) |
| `room` | a run has waited an hour for room to start (`FOLDRUN_ROOM_ALERT_MIN`) — it keeps its place and starts when there is room; see [waiting for room](budgets-and-billing#waiting-for-room) |

Each is sent once per occurrence, not once per check: an alarm that repeats
every thirty seconds gets muted, and a muted alarm is the same as no alarm.
The budget marks reset with the month, and a quarantine is forgotten as soon
as the flow succeeds again, so the next outage is announced as its own.

**They follow `failed`.** If a destination is told about failures it is told
about these too, because each one is a failure that produces no failed run —
and nobody thinks to opt in to hearing about something that has not
happened. Naming one explicitly in `events:` also turns it on. To have none
of them, leave `failed` out of the list.

## Thresholds: `alerts:`

A failure is told when it happens. A project can also ask to hear when a
pattern crosses a line, with `alerts:` in its `AGENTS.md` (or the organization's):

```yaml
alerts:
  failure_rate: 30%   # of the runs that finished in the last 24 hours…
  min_runs: 5         # …once at least this many have (default 5)
  credits_day: 2000   # credits charged in the last 24 hours
  run_minutes: 45     # a run still going after this long
  stale_days: 30      # an agent that has not run in this many days
  cost_spike: 3       # a run that cost 3× its flow's average over the week
  runs_per_hour: 20   # one flow started this many times in an hour
  new_host: true      # an agent reached a site it never reached before
```

A project's `alerts:` replaces the organization's whole: once it has its own,
the organization's thresholds no longer apply there, and `alerts: {}` means none
for that project (`new_host: false` turns off one the organization has on).
Without an `alerts:` of its own it takes the organization's.

Each comes to `notify:` as event `alert` — like the three above it follows
`failed`, or name `alert` in `events:` — at most once a day per rule, and once
per slow run: "⚠ blog-desk: 6 of its last 15 runs failed", "⚠ blog-desk was
charged 2,340 credits in a day", "⚠ blog-desk: daily has been running 52
minutes". Test runs are left out.

`stale_days` is about the agents rather than the runs: an agent whose latest
work in a run started more than that many days ago — or that has never run and whose
file has not changed in that long — is told once per idle spell, and again
weekly while it stays idle: "blog-desk: agent fact-checker has not run in 45
days". An agent nobody runs still holds its tools and secrets; this is the
nudge to retire it. The agent list marks it *not run in 30+ days*, and
`foldrun agent ls --stale` lists them. Counted from the runs the install
keeps, so an agent whose last run was pruned reads as never run.

Three watch for behaviour that is out of character rather than broken:

- `cost_spike` — a run that finished in the last day and cost at least that
  many times the average of its flow's earlier runs this week (it needs
  three of them first). Once per run: "blog-desk: a daily run cost 4.2× its
  usual".
- `runs_per_hour` — one flow started that many times in the last hour: a
  loop, a webhook sender retrying, a schedule written wrong. At most once a
  day per flow. Use **Project Settings → Policies → Pause runs** to pause the
  affected project now and `throttle:` to cap future starts.
  **Organization Settings → Defaults & policies → Pause runs** pauses every project.
- `new_host` — after each run, the sites every agent reached (from the
  egress lines on its trail) are compared with what it reached before, and a
  new one is told: "blog-desk: agent researcher reached a site it never
  reached before — files.example.net". The first sign of a prompt injection,
  a changed tool or a moved dependency. An agent's first run only records
  its sites. An agent whose sandbox has no egress proxy records none.

To stop a loop rather than hear about it, see `limits: repeat` in
[Tools](tools#limits--how-many-calls-an-agent-may-make). `foldrun check` and a deploy refuse an
`alerts:` they cannot read (a share that is not one, an unknown key). They are
listed with the other deliveries below.

## Proving it arrives

A notification path that has never been tested is not a notification path.
Every message here is sent when nobody is watching, to a destination nobody
has checked, through a mail domain nobody has verified — and on 2026-09-06
every run email had been going to a bin for weeks, with silence as the only
symptom. Silence looks exactly like nothing having gone wrong.

Project settings has a button that sends one real message to the saved
destination and reports what came back, including the provider's own words
on a failure. Those words are the value: "domain not verified" and "you can
only send to your own address" send you to two different pages, and a status
code sends you to neither. `POST /v1/projects/<ws>/notify/test` is the
same thing. A project gets 10 test sends an hour; past that the button
says to wait.

## Where it is set, and the rule that bites

`notify:` lives in the organization's `AGENTS.md` and every project inherits it.
A project may declare its own — and when it does, its block **replaces**
the organization's whole, it does not merge. A project that wants the organization's
destination and events simply says nothing.

## What arrives

**The subject is the run's headline** — the first line of the last agent's
reply — followed by its summary. Ids and costs are in the body. The subject
is meant to be read on a phone: "BAD — 3 targets fell out of the top 20" is
the whole message; "run-mtmv20up-oote completed" is not.

The body, and the webhook's JSON:

```json
{
  "text": "BAD — 3 targets fell out of the top 20 · rank-desk/run-… · $1.01",
  "workspace": "rank-desk", "runId": "run-…", "flow": "rankings",
  "status": "completed", "summary": "…", "costUsd": 1.01,
  "startedAt": "…", "finishedAt": "…",
  "approveUrl": "…", "rejectUrl": "…",
  "links": [{ "step": 3, "agent": "publisher", "approveUrl": "…", "rejectUrl": "…" }]
}
```

A run waiting on a person (`status: "awaiting-approval"`) also carries
`gates`, each opening waiting by its id, and each link names the opening it
decides:

```json
{
  "status": "awaiting-approval",
  "links": [{ "step": 3, "agent": "publisher", "gate": "sg-…", "approveUrl": "…", "rejectUrl": "…" }],
  "gates": [{ "gate": "sg-…", "step": 3, "agent": "publisher" }]
}
```

An agent whose start a hook holds ([hooks](hooks#ask-before-an-agent-starts))
is in `gates` with `kind: "hook"` and `asks` (`[{ hook, reason }]`), and has
no link: it is decided by its id, signed in.

`text` is what Slack, Discord and ntfy render as-is; the rest is for anything
that wants the data. A webhook URL is the one integration: those services,
and every phone-push relay, all accept a POST of that shape.

Every delivery says which shape its body has, in `x-foldrun-webhook-version`
(today `1`, also in the `foldrun-webhooks/1` user agent). Within a version the
body only gains fields, so ignore the ones you do not know. A field removed,
renamed or given another type is a new version, announced in What's new at
least six months before the old shape stops being sent.

## Webhook deliveries, retries and redelivery

Every webhook send is a **delivery**: recorded first, attempted at once,
and — when the receiver is down, slow or answers anything but 2xx — tried
again on a backoff from the platform's worker:

| attempt | when |
|---|---|
| 1 | at once |
| 2 | 1 minute after the first failed |
| 3 | 5 minutes after that |
| 4 | 30 minutes |
| 5 | 2 hours |
| 6 | 6 hours |

After the sixth the delivery is `failed` and stays in the log, one press
from a redelivery. Each attempt has an 8-second timeout and is written down:
the status code, how long it took, the first 500 characters of the answer
and the error. The log is kept 30 days.

Every attempt carries these headers:

| header | |
|---|---|
| `X-Foldrun-Delivery` | the delivery's id, `dlv_…` — **the same on every attempt and every redelivery**. Dedupe on it: a receiver that took attempt 2 but timed out answering may see attempt 3 |
| `X-Foldrun-Event` | `failed`, `completed`, `blocked`, `awaiting-approval` (a question too: its body has `reason: "question"`), `quarantined`, `sla`, `budget`, `room`, or `test` |
| `X-Foldrun-Attempt` | 1, 2, … |
| `X-Foldrun-Timestamp`, `X-Foldrun-Signature` | when `signing_secret:` is set — see below |
| `webhook-id`, `webhook-timestamp`, `webhook-signature` | when `signing_secret:` is set: the same delivery signed to the [Standard Webhooks](https://www.standardwebhooks.com) spec; `webhook-id` is the delivery id |

The body and every header are also in the API's OpenAPI document, under
`webhooks` (`GET /v1/openapi.json`).

The URL is read from `notify:` at each attempt, so fixing a typo in it is
picked up by the next retry. The body is kept as first sent, so a retry is
the same bytes.

**Where to see it.** The project's **Flow notifications** page, under *Out* in its
sidebar, lists every delivery, its status, its attempts, and a
**Redeliver** button. Its **New webhook** button (for a person who may
manage the project) goes to the project's settings, where `notify:` is set
and tested. From a terminal, `foldrun webhooks deliveries --to
<ws>` (`--failed` for the ones that gave up) and `foldrun webhooks
redeliver <id> --to <ws>`; over HTTP, `GET
/v1/projects/<ws>/notify/deliveries` and `POST
…/deliveries/<id>/redeliver`. A redelivery is one attempt, now, with the
same id and body, signed afresh. The log shows a gate's approve and
reject links as `[redacted]`: they decide without a login, and every role
can read the log. The receiver still gets them, on a redelivery too.

**An endpoint that stays down is switched off.** When every attempt to a
project's URL has failed for **3 days running** (the operator's
`FOLDRUN_WEBHOOK_DISABLE_DAYS`), the next delivery to give up after all
six attempts switches it off, and the platform emails the organization's owner
once. A first attempt that fails does not switch it off on its own, however
old the last failure: its retries get their chance. Deliveries made while it is off are
recorded as `skipped`, not attempted. To turn it back on, fix the receiver
and press Redeliver, or send a test (`foldrun notify test --to <ws>`): the
first accepted one switches it on. Changing the URL in `notify:` starts it
fresh.

A laptop install has no worker to retry from: there a webhook is one
attempt, with the same headers, and no log.

## Verifying a delivery

With `signing_secret:` set, every delivery is signed twice: to the open
[Standard Webhooks](https://www.standardwebhooks.com) spec, and in foldrun's
own `X-Foldrun-Signature` scheme. Both are HMAC-SHA256 over a timestamp and
the body. Check either one before acting on a delivery.

**Standard Webhooks (recommended).** Use the spec's library for your
language — `standardwebhooks` on npm and PyPI, and for Go, Java, Ruby, PHP,
Rust, C# and more. It checks the signature, the five-minute window and the
id. Give it the secret as `whsec_` followed by the base64 of the secret's
value (a secret you stored already in `whsec_…` form is given as it is):

```js
import { Webhook } from "standardwebhooks";

const wh = new Webhook("whsec_" + Buffer.from(process.env.FOLDRUN_SIGNING_SECRET).toString("base64"));
const event = wh.verify(rawBody, headers); // throws on a forgery or a stale delivery
```

```python
import base64, os
from standardwebhooks.webhooks import Webhook

wh = Webhook("whsec_" + base64.b64encode(os.environ["FOLDRUN_SIGNING_SECRET"].encode()).decode())
event = wh.verify(raw_body, headers)
```

A foldrun webhook flow checks it with `signature: standard`
([flows](flows#checking-any-senders-signature)), so one project's
notifications can start another project's flow.

**foldrun's own scheme**, without a library:

1. Read `X-Foldrun-Timestamp` (Unix seconds) and refuse it when it is more
   than five minutes from your clock — a captured delivery replayed later
   carries an old one, and the timestamp is inside the signature, so it
   cannot be swapped for a fresh one.
2. Compute the hex HMAC-SHA256 of `"<timestamp>.<raw body>"` with the
   secret's value, and compare it to `X-Foldrun-Signature` after its
   `sha256=` prefix, in constant time. Use the raw bytes of the body —
   re-serialised JSON will not match.
3. Dedupe on `X-Foldrun-Delivery`.

Node:

```js
import crypto from "node:crypto";

export function verifyFoldrun(rawBody, headers, secret, toleranceSec = 300) {
  const ts = headers["x-foldrun-timestamp"];
  const sig = (headers["x-foldrun-signature"] ?? "").replace(/^sha256=/, "");
  if (!ts || !sig) return false;
  if (Math.abs(Date.now() / 1000 - Number(ts)) > toleranceSec) return false;
  const want = crypto.createHmac("sha256", secret).update(`${ts}.${rawBody}`).digest("hex");
  return sig.length === want.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want));
}
```

Python:

```python
import hashlib, hmac, time

def verify_foldrun(raw_body: bytes, headers, secret: str, tolerance=300) -> bool:
    ts = headers.get("X-Foldrun-Timestamp")
    sig = (headers.get("X-Foldrun-Signature") or "").removeprefix("sha256=")
    if not ts or not sig or abs(time.time() - int(ts)) > tolerance:
        return False
    want = hmac.new(secret.encode(), f"{ts}.".encode() + raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(sig, want)
```

Answer 2xx as soon as it is verified and recorded; do the work after. A
receiver that takes longer than 8 seconds is counted as failed and is
sent the delivery again.

<span id="account-webhook-subscriptions"></span>

## Organization webhook subscriptions

`notify:` is written in files (a project's `AGENTS.md`, or the organization's,
which every project inherits) and deployed. A **webhook subscription** belongs to
the organization: one URL that hears the events it lists from every project, or
from the ones it names, made through the API, the CLI or the organization's **Event subscriptions** page (*Out* in the organization sidebar), with no file to deploy. An admin with access to every
project makes and reads them (a key scoped to some projects is refused).

```sh
foldrun webhooks subscriptions add https://hooks.example.com/foldrun \
  --events failed,blocked,awaiting-approval --projects rank-desk,seo
# prints the signing secret once: whsec_…
foldrun webhooks subscriptions test whs_…
```

or `POST /v1/webhooks` with `{ "url", "events", "projects"?, "description"? }`
([API](api)). The answer carries the
subscription and its `secret`, shown that once; later reads show only its
first characters, and a retry of the same request with its `Idempotency-Key`
answers `secret: null` (rotate it if it was lost). At most 25 per organization.
`workspaces` names projects the organization has now; a name for a project not
made yet is refused.

| Event | Sent when |
|---|---|
| `failed` | a run failed; also a connection that needs reconnecting or is about to expire (a notice's body, with no `runId`) |
| `completed` | a run finished (not a quiet flow's, nor a test run's) |
| `blocked` | a run finished but did nothing ([above](#blocked--a-run-that-finished-but-did-nothing)) |
| `awaiting-approval` | a run is held: a gate or an agent's question waits on a person, or an agent with `wait: event` waits for its event (the `text` says which; an agent's question has `reason: "question"`, and in a subscription's body `asking: true`) |
| `quarantined`, `sla`, `budget`, `security`, `room`, `alert`, `provider`, `paused` | the notices described on this page |
| `asking` | a filter: `awaiting-approval` only when it is an agent's question |
| `*` | every event above |

A subscription takes the events it names, exactly: unlike `notify:`, where
`blocked` and the notices follow `failed`, one listing only `failed` hears no
blocked run and no notice. List each (or `*`).

A subscription does not depend on any project's `notify:`: an event is sent
to every matching subscription whether or not the project declares one.
`test` is never sent by an event; only `foldrun webhooks subscriptions test`
(or `POST /v1/webhooks/<id>/test`, ten an hour, a test redelivered counting among them) sends it.

A notice about the whole organization — a model provider not answering, the
organization's budget, a connection no project owns — goes only to subscriptions
to every project, never to one scoped to some projects. A delivery is
retried to the subscription's URL as it is when the retry comes due, and
only while the subscription still covers that project and lists that event. A
project renamed keeps its place in a subscription's list under the new
name, and its deliveries follow it; a project deleted leaves it, and a subscription that named only that
project is turned off (still naming it, never widened to every project):
set its projects before turning it back on, or a new project given the old
name is heard.

What arrives is the body under [What arrives](#what-arrives), **without**
`approveUrl`, `rejectUrl` and `links`: a subscription reaches beyond one
project, and a link that decides a gate without a login stays with the
project's own `notify:`. Every delivery is signed to the
[Standard Webhooks](#verifying-a-delivery) spec with the subscription's own
secret (`webhook-id`, `webhook-timestamp`, `webhook-signature`), and also
carries `X-Foldrun-Delivery`, `X-Foldrun-Event`, `X-Foldrun-Attempt` and
`X-Foldrun-Subscription` (its `whs_…` id). Any Standard Webhooks library
verifies it with the `whsec_…` secret as given — `new Webhook(secret)`,
with no base64 decoding and no `whsec_` added: the examples under
[Verifying a delivery](#verifying-a-delivery) start from a `notify:` secret,
which is not in that form yet. `workspace` is `null` in an organization-wide
notice and in a subscription's test, not a project's name.

Deliveries are kept, retried (at once, then 1m, 5m, 30m, 2h and 6h; a test
is attempted once, never retried) and
redelivered exactly as [`notify:` ones](#webhook-deliveries-retries-and-redelivery),
in a log of their own: `foldrun webhooks deliveries --subscription <id>` and
`foldrun webhooks redeliver <dlv> --subscription <id>`, or the subscription's
**Deliveries** on the organization's Event subscriptions page. The same address checks apply: on foldrun's
platform, https only and no private or internal address (a self-hosted
install that sets `FOLDRUN_EGRESS_ALLOW_PRIVATE=1` allows both). No redirect
is followed: a 3xx answer is a failed attempt. A delivery is sent only while
the subscription still covers the project it came from. A URL that fails every delivery for
days is switched off and the owner is emailed; an accepted test or redelivery
switches it back on.

`foldrun webhooks subscriptions set <id>` changes it: `--receiver <url>`,
`--events`, `--projects a,b` (or `'*'` for every project), `--description`, `--enabled false`
to stop it (a retry that comes due while it is off is skipped, not
sent later; one not yet due goes to the URL as it is then; a person's
test or redelivery still goes) and `--enabled true` to start it again (a retry still waiting
then goes as scheduled), `--rotate-secret` for a new secret, printed once (the old one stops at
once). `foldrun webhooks subscriptions rm <id>` deletes it and its log.

### Describing them: AsyncAPI

Every webhook foldrun sends, `notify:` and subscriptions alike, is described
as an [AsyncAPI 3.0](https://www.asyncapi.com) document at
`GET /v1/asyncapi.json` (no key needed): one message per event, with its
headers and body schema. `foldrun api spec --asyncapi --out asyncapi.json`
saves it, for a code generator or a contract test of your receiver. The
OpenAPI document's `webhooks` section says the same, from the same source.

## Approve and reject links

A run parked on a person sends its notification with two links per waiting
agent — `links` carries every pair, `approveUrl`/`rejectUrl` the first.
`gates` lists each opening waiting on a person by its id (also in webhook
bodies to subscriptions, which carry no links): `POST …/approve` with
`gate` decides that opening and nothing that opened since. Every gate takes
one answer, whoever gives it: a link clicked after someone else decided
says the gate was already decided, and changes nothing.
Clicking one opens a page that shows what is waiting and asks for the
decision — it never decides on the GET, because inbox link-checkers follow
links. The token in a link is bound to that one agent in that run, to a moment (the
flow's `approve_within:`, else a week), and — when the mail went to an
address in the flow's `approvers:` — to that person, so a forwarded mail
decides as nobody. It is derived, never stored; a key rotation kills every
old link at once, and a link that has decided is spent. A `wait: event` park
gets no link: it is waiting for a machine.

The links exist only when the install knows its own public address
(`FOLDRUN_PUBLIC_URL`). Without it the notification goes out without them and
the run is approved from the dashboard.

## Email

Notification email is **your mail**: a desk telling its owner what it
found comes from the sender you chose. Set `RESEND_API_KEY` and
`EMAIL_FROM` as organization secrets — the same key an email tool of your own
would use — and every notification goes out through your key, from your
address, under your domain's reputation and your inbox's rules. `EMAIL_FROM`
must be an address the Resend organization behind that key may send from (a
verified domain, or Resend's onboarding sender for testing).

An organization that has set neither still gets its notifications: they fall
back to the platform's connection and come from `foldrun <hello@foldrun.io>`.
An invite, a sign-in code, a password-reset link, an address confirmation,
a security notice and a low-balance warning are the platform's own mail and
always come from foldrun; the platform never sends those through your key
(each of the first five carries something that signs a person in). Only a
self-hosted install with no mail sender of its own sends them through the
organization's.

## Choosing what mail you get

Every mail the platform sends belongs to a category, and each person
chooses which they take — under **Profile → Notifications**, with `foldrun
notifications` / `foldrun notifications set <category> on|off`, or through
`GET`/`PATCH /v1/me/notifications`. The choice is asked at the moment of
sending, so it holds for every mail, from every part of the platform.

| category | what | can be turned off |
|---|---|---|
| `security` | password resets, email confirmations, a login moved, an organization made for you | no |
| `invites` | an invitation to join an organization | no |
| `billing` | payment receipts, renewal and expiry notices, and work stopped when credits run out | no |
| `account` | a notification webhook switched off after days of failures; a close request; an API route the organization still calls that is being switched off | no |
| `run-alerts` | a project's `notify:` email: failed, completed, blocked, quarantined, `sla`, `budget`; and the mail to a flow's owner when no `notify:` would tell anyone | yes — per project |
| `approvals` | a run waiting for you, with approve and reject links | yes — per project |
| `low-balance` | credits below the warning level | yes |
| `product-updates` | what changed in foldrun | yes |
| `texts` | Text messages, on CloudAgent | yes |

Where available, text messages on CloudAgent can go to a verified Iranian mobile number.
Use **Profile → Notifications → Text messages** or `foldrun notifications set texts off`
to turn off texts about the first support answer after you write, a disabled webhook
subscription, low credit or a flow that switches itself off. This leaves email unchanged.
The email choices for low balance and run alerts also apply to their texts.

The switch does not affect codes, sign-in changes, key expiry or billing texts.
A change or removal of a mobile number can trigger a notice to the previous number.
For organization notices addressed to a shared inbox, the owner's verified number
can receive the text.

The four that cannot be turned off are how you get back into the organization
and how you hear that something you rely on has stopped; the page shows
them, switched on and locked, with that reason. `run-alerts` and
`approvals` can be off for one project and on for the rest (`foldrun
notifications set run-alerts off --to seo-desk`).

**Unsubscribing from a mail.** Every mail in an optional category carries a
one-click unsubscribe, as RFC 8058 describes: `List-Unsubscribe:
<https://…/v1/unsubscribe?token=…>` and `List-Unsubscribe-Post:
List-Unsubscribe=One-Click`, so the mail client's own Unsubscribe button
works, plus a "Stop …" link at the bottom that opens a page asking first
(opening a link never unsubscribes — inbox scanners open links). The token
is signed by the install, names one address, one category and — for run
alerts and approvals — one project, and works for 180 days. No login is
needed, and the address need not belong to anyone with one: a `notify:
email` that reaches a shared inbox can be unsubscribed by whoever reads it.
A choice made this way shows on that person's Profile → Notifications, and
is turned back on there.

The links need the install to know its public address
(`FOLDRUN_PUBLIC_URL`); without it mail goes out without them, and
preferences are still honoured.
