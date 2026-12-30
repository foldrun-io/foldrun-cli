# Using the API

What every route has in common: how to sign a request, which version answers
it, how fast you may call, how to retry safely, and what an error looks like.
The routes themselves are in [api](api.md); the machine-readable description
is `GET /v1/openapi.json` (OpenAPI 3.1, no key needed), and the dashboard
renders it at **Docs → API reference**.

## Authentication

```sh
curl -H "Authorization: Bearer $CLOUDAGENT_TOKEN" "$CLOUDAGENT_URL/v1/projects"
```

A key comes from **API keys** and carries a role (viewer, editor,
admin) and a project scope no wider than the person who minted it. The
dashboard uses the session cookie instead; both go through the same funnel. A
handful of routes are a person's alone and refuse a key — see
[api](api.md#authentication).

## Versions

Use `/v1/organization/defaults` for the old `GET` and `PATCH /v1/account` defaults operations and for `/v1/team/defaults`. The member-list operation `GET /v1/team` now lives at `GET /v1/organization`. For other `/v1/account/<suffix>` and `/v1/team/<suffix>` organization operations, use `/v1/organization/<suffix>` with the same method. The former `/v1/library/<kind>` and flat shelves (`/v1/knowledge`, `/v1/tools`, `/v1/hooks`, `/v1/memory`) now live at `/v1/organization/<kind>`, including their history. Published skills remain at `/v1/skills`. Use `/v1/cli/organization` in place of `/v1/cli/team`. Retired paths return 404 on a current server even with an older version pin.


The API is versioned by date, Stripe-style: each request is answered in your
organization's version, set below.

- **No header**: for an API key, your organization's pin (**API keys → API**, or
  `PATCH /v1/organization/api {"version": "2026-10-01"}`), and with no pin, the
  current version. For compatibility, unversioned source, skills library
  and gallery reads and replacement deploys use the pre-attachment contract.
  The dashboard always uses the current version: it ships
  with the platform, so a pin never applies to it.
- **An unknown version** — a typo, a date that was never released, one
  retired after its support window — is a `400`, not a silent fallback to
  current. The body lists the versions that server supports. For example, on a server running `2026-10-26`:
  `{ "error": "…", "code": "unknown_api_version", "known": ["2026-10-01", "2026-10-26"] }`
  (`code` is `bad_api_version` when the header is not a `YYYY-MM-DD` date).
- **What moves the version**: only a change an existing caller would break
  on — a field removed or renamed, a type changed, a status code changed. A
  new route, a new optional field or a new value in a list does not; write
  clients that ignore fields they do not know.
- **Older pins keep their shape.** When a breaking change ships, a caller
  pinned before it gets the response transformed back to the shape its
  version promised.

The versions so far:

| Version | What changed |
|---|---|
| `2026-12-29` | Requests use project field names: `?project=` and the body fields `project`, `projects`, `allProjects` and `ifProjects` (were `workspace`, `workspaces`, `allWorkspaces` and `ifWorkspaces`). The old names are deprecated: every pin may still send them until the [sunset](#old-paths-for-30-days) of the old routes, with `Deprecation` and `Sunset` headers; after it an old name is a `400` that names the new one. The audit action `secret.workspaces` is `secret.projects`; earlier pins see `secret.workspaces`. See [project request fields](#project-request-fields). |
| `2026-12-27` | HTTP JSON responses use project and organization field names. Earlier pins receive their previous response names. |
| `2026-12-25` | New Claude Code keys use `modelAccess` on an API key. Requests to create or rotate the older gateway-only kind return 400 on every pin. |
| `2026-12-24` | Organization and project replace older names in API fields, OAuth scopes and audit actions. Earlier pins receive the legacy response fields and audit action names on supported endpoints. The renamed routes take effect for every pin; the old paths answer as deprecated aliases for 30 days ([old paths](#old-paths-for-30-days)). See [request fields by version](#organization-request-fields). |
| `2026-12-23` | Eval starts can enforce launch budgets and caps. The acceptance confirms enforcement with `launchCapsHeld: true`. |
| `2026-12-22` | Project vocabulary omits loose scripts. Earlier pins receive empty script lists. As an exception to the usual sunset policy, for every pin the loose-script library and history, script asset creation and script sharing have been removed. Use folder tools for callable programs. |
| `2026-12-21` | `GET /v1/billing` reports spendable credits in `paysFrom.creditsUsd`. Earlier pins receive the remaining top-up balance as `paysFrom.toppedUpUsd`. |
| `2026-12-20` | Usage and rates omit the retired plan balance and carry-forward terms. Earlier pins receive `credits.pots.planUsd: 0` on usage and `rollover: false`, `rolloverCapCredits: 0` on any returned plan. Older JSON statements, billing entries and organization exports report `carriedUsd: 0` on grants and `draw: null`. Older exports also return `pots: null`. |
| `2026-12-19` | Parsed flow lines drop `model`, `models` and `effort`. Optional `retryModels` and `retryEffort` apply to retries only. Earlier pins show the old line options as written. Setting `model` or `effort` on a flow line returns `400` on every API pin. Both PATCH options forms accept `null` to clear either legacy setting. Set initial defaults in agent or flow frontmatter and use a `retry` mapping to change settings on existing retries. |
| `2026-12-18` | [Skill attachments](api#deploy) travel as base64. Earlier pins omit them from source, library and gallery listings, refuse individual attachment reads with `400`, and keep omitted attachments on deploy. Encoded writes require an explicit version of `2026-12-18` or later. Older clients must update to deploy attachment paths. |
| `2026-12-17` | This release moved private script and skill names to `agentLocal`. Earlier pins used the top-level lists. Servers running the December 22 change return empty script lists on these pins. |
| `2026-12-16` | [HTTP 402 credit errors](api#errors) carry the balance needed, current balances and the billing link. Earlier pins on run routes keep the previous codes. |
| `2026-12-14` | No "step" in the API: a number in the flow is `at`, an agent's name `agent`. A run's `steps` are `agents` (`GET …/runs`, `…/runs/<id>`, its stream, every start and `?wait` answer), and so are a flow's parsed lines (`GET …/<project>`, `…/flows`, `PATCH …/flows/<flow>`); an index `step` is `at` (approvals and questions, message, compare, compute's `waiting`, insights' evidence, hooks' `recent`, `rerunOf`; approve, the approve link and events answer `at` in place of `steps`); counts named `steps` are `agents` (schedule, compute's `inUse`, usage `bySize`, budget gates) or `ran` on a row that is one agent (observe, insights); compute's `stepVcpu`, `stepMemGiB`, `stepDiskGiB`, `stepDefault` are `agentVcpu`, `agentMemGiB`, `agentDiskGiB`, `agentDefault`. Usage buckets count `agents` (`totals`, each project, its `byFlow` and `byAgent`). Requests take `at` (and `agent` on message) and still read `step`; an `at` and `step` that disagree are a `400`, and so is a null `at` beside a `step`. Approve with nothing named decides the one agent waiting, and with several is a `400` listing them unless the body says `all: true`. An agent that took a kept answer (`reuse: true`) says where from as `reusedFrom: { run, at, time }`. A caller pinned earlier gets the old names (`reusedFrom: { run, step, at }`), and the old approve. |
| `2026-12-13` | Hook listings and hook test responses rename `tool.call`, `tool.result`, `step.start`, `step.end`, `delivery` and `start` to `tool.before`, `tool.after`, `agent.before`, `agent.after`, `webhook.before` and `run.before`, respectively. Earlier pins receive the old event names. |
| `2026-11-30` | The old platform plans are gone: `GET /v1/pricing` and `GET /v1/organization/usage/rates` (its `catalogue`) no longer carry `plans`, and `GET /v1/billing/wallet` no longer carries `dunning`. A caller pinned earlier gets `plans: []` and `dunning: { "status": "none" }`. The routes `/v1/billing/plans` and `/v1/billing/subscribe` are removed. |
| `2026-11-29` | An organization key with no separate wallet limit can return `null` for `walletUsd`, including `modelAccess.walletUsd`. Earlier pins receive `100000` for that value. |
| `2026-11-22` | One API, as Anthropic's: every refusal is Anthropic's error body, `{ "type": "error", "error": { "type", "message" } }`, with a `code` and figures inside `error` — the body `/v1` answers with. The key may be sent as `x-api-key` as well as `Authorization: Bearer` (that part breaks nothing). A caller pinned earlier, and a browser, keep `{ "error": "..." }`. |
| `2026-10-26` | `GET /v1/organization/usage`: `ledger.providerCostUsd` and `ledger.marginUsd` are withdrawn. They were the platform's own accounting of your lines, not part of your organization. A caller pinned to `2026-10-01` still gets both keys, as `null`: the values are withheld, not reproduced. |
| `2026-10-01` | The first dated version. CLIs released before 16 Dec 2026 send it. Subsequent CLIs pinned `2026-12-14`, `2026-12-16` and then `2026-12-17`. |

The CLI now sends `2026-12-29`. If an older platform refuses that pin, the
CLI retries with the newest version both support, back to `2026-10-01`. For a platform before the organization rename, the CLI also uses the earlier route paths and filter values. An older pin on a current server selects the older request and response fields where supported. The server still expects the current route paths. Attachment requests use an explicit pin and are exempt from automatic fallback.
When there is no common version, the command exits with status 1. A
CLI older than the platform allows is updated by running `curl -fsSL https://cloudagent.ir/install.sh | sh`
again. `cloudagent version` shows the platform too, and warns when its commands
would be refused.

### Organization request fields

On the current server, send `account` with a pin before `2026-12-24` and
`organization` with `2026-12-24` or later in these POST request bodies:

- Sign-up at `/v1/auth/signup` and organization switching at `/v1/auth/session`.
- Partner billing at `/v1/billing/partner/topups`, `/v1/billing/partner/topups/quote`,
  `/v1/billing/partner/plans`, and `/v1/billing/partner/plans/offer`.

The deployed storefront can still send an unversioned signed request with
`account`. Its successful response uses the `2026-12-23` contract.

### Project request fields

From `2026-12-29`, requests name projects the way answers have since
`2026-12-27`:

- the query parameter `?project=` (was `?workspace=`) on `GET /v1/secrets`,
  `/v1/audit`, `/v1/insights`, `/v1/issues`, `/v1/me/inbox`,
  `/v1/me/onboarding`, `/v1/assistant/conversations`, `/v1/identity` and
  `/v1/organization/jobs`;
- the body field `project` (was `workspace`) on `/v1/secrets` (PUT, PATCH,
  DELETE), `POST /v1/keys`, `POST /v1/oauth/start`, `/v1/oauth/device`,
  `/v1/oauth/reconnect`, `PATCH /v1/me/notifications` (also in each of
  `preferences`), `POST /v1/organization/backups/requests` and
  `POST /v1/organization/telemetry/test`, and `checklist.project` on
  `PATCH /v1/me/onboarding`;
- `projects` (was `workspaces`) on `POST /v1/keys`, `POST /v1/organization`,
  `PATCH /v1/organization/members/<id>`, `/v1/secrets` (PUT, PATCH),
  `POST /v1/webhooks`, `PATCH /v1/webhooks/<id>`, `POST /v1/mcp/clients` and
  `POST /v1/mcp/oauth/authorize`, with `shown.projects` and
  `shown.allProjects` (were `shown.workspaces`, `shown.allWorkspaces`) there;
- `ifProjects` (was `ifWorkspaces`) on `PATCH /v1/secrets`.

The old names are deprecated, on the same clock as the
[old paths](#old-paths-for-30-days): until the sunset, every pin may still
send them, and the answer carries `Deprecation` and `Sunset` headers (no
`Sunset` while the date is not set). After the sunset an old name is a `400`
that names the new one, on every pin. Sending both names of one field is
always a `400`. Answers are unchanged.

### Deprecation policy

- A version stays supported for **at least 12 months** after the version that
  replaces it is released. A pin to a retired version is answered as the
  current version, never refused.
- Every breaking change is announced in **What's new** (the dashboard's
  changelog, `GET /v1/changelog` and `cloudagent changelog`) on the day it
  ships: the version that brought it and what changed, and every deprecated
  route with the date it stops answering.
- **Checked before it ships.** Every change to the platform is compared with
  the version that is deployed. A route or documented field taken away, a
  type changed, or a request field made required cannot ship unless it comes
  as a new dated version, with the old shape kept for older pins. A route
  can only be removed once its deprecation has passed its sunset date.
- **You are told if it affects you.** Every request is counted by the
  version that answered it, and a call to a deprecated route by the key or
  person that made it. **API keys → API** and `cloudagent api version` show the
  last 30 days. An organization that called a deprecated route in the last 30
  days is emailed when it is first seen doing so, and again 90, 30 and 7
  days before the sunset — one email at each of those points, naming the keys that still
  call it. This is required mail: it cannot be switched off, because it is
  the only warning before something you rely on stops.
- A route on its way out answers with
  [`Deprecation`](https://www.rfc-editor.org/rfc/rfc9745) (`@<unix time>` it
  was deprecated) and, once the date is fixed,
  [`Sunset`](https://www.rfc-editor.org/rfc/rfc8594) (the HTTP date it stops
  answering), plus `Link: <…>; rel="deprecation"` to where the replacement is
  described. The sunset is at least six months after the deprecation.

### Old paths for 30 days

The routes renamed on `2026-12-24` still answer at their old paths for 30 days:
`/v1/workspaces/…` as `/v1/projects/…`, `/v1/account` as
`/v1/organization/defaults`, `/v1/account/…` and `/v1/team/…` as
`/v1/organization/…`, `/v1/library/<kind>` and the flat shelves (`/v1/tools`,
`/v1/hooks`, `/v1/knowledge`, `/v1/memory`) as `/v1/organization/<kind>`, and
`/v1/cli/team` as `/v1/cli/organization`. Only an operation that existed
answers. The new route signs the call in and checks its scopes, so a key
reaches exactly what it reaches on the new path. A call that names no
API version and has no pin gets the shapes of `2026-12-14`, what these
paths answered before the rename.

Every answer carries `Deprecation`, `Sunset` (the day the alias ends, 30
days after the release) and `Link: <new path>; rel="successor-version"`, and
**API keys → API** lists the old routes your keys still call with that day.
From the sunset an old path answers `404` with code `route_moved`, naming its
new route. Move to the new paths, or
update the CLI to 75 or later.

Sender URLs are not aliased: `/v1/hooks/<organization>/<project>/<flow>`,
`/v1/inbox/…`, `/v1/events/…` and the old `/a2a/<organization>/<project>/…`
moved to `/v1/inbound/<id>` and `/a2a/<id>` with no alias.

## Rate limits

Every authenticated request counts against two buckets, and both must have
room: one for **the key or person** making it, one for **the whole organization**
(three times the first). Reads (`GET`, `HEAD`) and writes count separately,
per one-minute window. Health, status and version reads
(`/v1/healthz`, `/v1/status`, `/v1/version`), signing out and ending a
support view are never counted or refused; neither is the public `GET /v1/pricing`:

| Subscription | Reads / key | Writes / key | Reads / organization | Writes / organization |
|---|---|---|---|---|
| none (and self-hosted), Starter | 300 | 60 | 900 | 180 |
| Pro | 600 | 120 | 1,800 | 360 |
| Max | 3,000 | 600 | 9,000 | 1,800 |

Once the platform operator switches [plan limits](budgets-and-billing#plan-limits)
on, the plan's **API rate** replaces this table: the first row (300 reads,
60 writes a key) times the plan's figure — 1× with no plan or on Starter,
3× on Pro (900 / 180 a key), 10× on Max (3,000 / 600). API keys → API and `cloudagent api version` show the numbers that hold your organization.

Every response carries the bucket closest to its limit:

```
X-RateLimit-Limit: 600
X-RateLimit-Remaining: 597
X-RateLimit-Reset: 1790000000     # Unix seconds when the window resets
```

Over the limit the answer is `429`, with `Retry-After` in seconds and

```json
{ "error": "rate limit: this API key may make 120 writes a minute — retry in 41s", "retry_after": 41 }
```

Your organization's limits are on **API keys → API** and at `GET /v1/organization/api`.

### Model requests a minute (`/v1/messages`)

Model calls have one more limit, shared by every key in the organization (the
per-key limits above still apply): **requests started a minute**, Starter 60,
Pro 120, Max 240, and 120 with no plan (the operator's settings; on a
self-hosted install `gateway.org_rpm`, where empty or 0 turns it off). A full
minute's requests may go at once; the allowance refills continuously.
`/v1/messages/count_tokens` and batches are not counted, and a provider retry
inside one request does not count again.

Past it the answer is `429` with `Retry-After` in seconds, in Anthropic's
shape, so Claude Code and the Anthropic SDKs wait and retry by themselves:

```json
{ "type": "error", "error": { "type": "rate_limit_error", "code": "org_rpm",
  "message": "Your organization has reached its limit of 120 requests a minute. Wait briefly and try again." },
  "request_id": "req_fr_…" }
```

Every answer to a model call carries `anthropic-ratelimit-requests-limit`,
`anthropic-ratelimit-requests-remaining` and `anthropic-ratelimit-requests-reset`
(an RFC 3339 time): your key's own requests a minute, or the organization's when
fewer of those are left. They are never the model provider's numbers. How many
calls may be open at once is not in them.

The organization also has a limit on **model calls open at once** across all
its keys: 24 (the operator's setting; on a self-hosted install
`gateway.org_concurrency`, where empty or 0 turns it off). Past it the answer
is `429` with `Retry-After: 2`, code `org_concurrency`; a call refused there
does not use one of the minute's requests.
The counters are shared by every server in the deployment. A self-hosted
install can switch them off with `FOLDRUN_API_RATE_LIMIT=off` (for example
behind its own gateway).

## Retrying safely: Idempotency-Key

The `POST`s that start or change something — run a flow, agent or eval,
rerun, stop, deploy, upload an asset, create, draft or append to a flow,
set a secret, mint a key, rotate a webhook, send a test notify, connect an
OAuth client, approve, answer or message a run, billing actions — accept

```
Idempotency-Key: <a UUID you generate, one per operation>
```

- The **same key with the same body** within 24 hours answers with the first
  response — same status, same body — and `Idempotent-Replayed: true`. No
  second run, no second charge.
- The **same key with a different body** is a `422`: a key names one request.
  `?wait` and `?timeout` do not count: a start retried with or without
  `?wait=true`, or with another timeout, is the same request and gets the
  first answer back (the run's id is in it, waited or not).
- The same key while the first request is still being answered is a `409`
  with `Retry-After: 1`.
- A `5xx` is not remembered, so a retry after a server failure is a real
  second attempt.
- A `503` with `Retry-After: 2` means the store that keeps keys is not
  answering: nothing ran, and the same key is safe to send again.
- A request that never finished (the server restarted mid-answer) holds its
  key for at most two minutes, then the key is free for a real retry.
- Minting or rotating a key: a replay says what was done but its `key` is
  `null` — the secret is shown once and never stored. Revoke that key and
  mint another. Rotating a webhook is the same: a replay's `path` is `null`.

Keys belong to the caller — your organization and the API key or person sending
them; another key of the same organization never gets your stored answer — and to
the route: use a fresh UUID per
operation, and the same one when you retry it. The OpenAPI document marks
every operation that honours the header. The CLI sends one on every such
call and reuses it on its own retry.

## Errors

Every error is Anthropic's error body — the same one `/v1/messages` answers
with — so one client reads both halves of the API (version `2026-11-22`):

```json
{ "type": "error", "error": { "type": "not_found_error", "message": "flow nightly not found" } }
```

`error.message` is the sentence to show a person; `error.type` follows the
status (the table below). Some carry a `code` a program can branch on —
`unknown_api_version`, `mail_not_configured`, `waiting_cap` — and the
figures that go with it, inside `error`.

Pinned before `2026-11-22` — and in a browser — an error is the older body,
the same fields beside one string:

```json
{ "error": "flow nightly not found" }
```

On the API host a few refusals come before the platform reads your
organization — an unknown path, a dashboard-only route, a body over the host's
limit — and those answer in the body of the version the request names, not the account's pin (the current one when it names none). The model routes (`/v1/…`) answer in Anthropic's
body whatever version is sent.

| Status | `error.type` | Means |
|---|---|---|
| 400 | `invalid_request_error` | the request is malformed |
| 401 | `authentication_error` | no credential, or a revoked one |
| 402 | `credits_empty` | [too few credits](api#errors) for this request |
| 402 | `billing_error` | another billing restriction, such as a spending limit |
| 403 | `permission_error` | your role or scope does not cover this |
| 404 | `not_found_error` | no such thing |
| 409 | `invalid_request_error` | conflict — a run already live (`overlap: skip`), a file changed under `ifMatch`, an idempotent request still in flight, or the organization already has its most runs waiting for their turn (`code: "waiting_cap"`, with `limit` and `waiting` — [how many runs may wait](budgets-and-billing#how-many-runs-may-wait); a webhook or inbound email gets this as a `503` with `Retry-After`) |
| 413 | `request_too_large` | body over 10 MB, or a deploy over 10 MB decoded or 16 MB as JSON |
| 422 | `invalid_request_error` | a refusal to read: a deploy with issues, an Idempotency-Key reused with a different body |
| 429 | `rate_limit_error` | rate limited — wait `Retry-After`; or, with `code: "busy_account"`, the organization already has its limit of deploys, run starts or uploads in progress ([busy at the door](#busy-at-the-door)) |
| 503 | `api_error` | with `code: "busy_install"`, the whole install is at its cap for deploys, run starts and uploads ([busy at the door](#busy-at-the-door)); wait `Retry-After` |
| 5xx | `api_error` | our fault; the detail is in our logs, not the response. Safe to retry with the same Idempotency-Key |

## One address

CloudAgent answers programs at one address, everything under `/v1`: the model
routes (`/v1/messages`, `/v1/models`) and the platform routes
(`/v1/projects`, `/v1/keys`, `/v1/organization/…`) together, for API keys, the
CLI and Claude Code alike — with one key, sent as `x-api-key` or
`Authorization: Bearer` on either half, and one error body.

```sh
curl -H "x-api-key: $CLOUDAGENT_TOKEN" https://api.cloudagent.ir/v1/projects
curl -H "x-api-key: $CLOUDAGENT_TOKEN" https://api.cloudagent.ir/v1/projects/my-desk/runs
```


The path carries the API's generation, `v1`; a dated version
([Versions](#versions)) carries every dated change inside it, as Stripe's and
Anthropic's do. Every platform route is named as in the
[reference](api.md); the organization's usage is `/v1/organization/usage/…`, because
`/v1/usage` is a key's own spend. The API's address is `https://api.cloudagent.ir`. API keys → API shows it, and `GET /v1/version`
names it as `urls.api` (with the dashboard's own address as `urls.app`).
`cloudagent login` moves a machine's calls there by itself. Signing in,
invitations, approvals and the other pages a person opens stay on the
dashboard's address; the API host answers those routes with a 404 that
says so.

## Calling models

Call models and gateway tools with an **API key with model access**. In
**API keys**, select **API key** and turn on **Also let it call
CloudAgent’s models**, or run `cloudagent keys create <label> --model-access`.
Use the same key for the platform API at its assigned role and project scope.
For Claude Code, set `ANTHROPIC_BASE_URL` to the returned `gatewayUrl` and
`ANTHROPIC_AUTH_TOKEN` to the key, or add `--claude-code` to the command.
Older Claude Code keys work until they expire or are revoked.

The organization's credits pay for its
calls ([budgets and billing](budgets-and-billing)). A limit of the key's own
(`capUsd`, `dailyUsd`) binds a key that serves end customers and any key of
an organization not on a plan. So does `walletUsd`: on an organization on its plan,
`walletUsd: 0` holds the key to the plan, while a positive amount binds only
its calls for end customers.

| Route | For |
|---|---|
| `POST /v1/messages` | a model call, whole or streamed |
| `POST /v1/messages/batches`, `GET /v1/messages/batches` | submit [Message Batches](#message-batches) or list your organization's batches |
| `POST /v1/messages/count_tokens` | what a request would count |
| `GET /v1/models` | lists the models the key can call. Claude entries use Anthropic's model IDs. Other catalogue models use `provider/model`, such as `bedrock/us.amazon.ergo-1.0`, and share the same pagination. When an organization key requests a list that includes the active lifecycle (the default), entries include the provider and payer, plus the Claude family when known. Catalogue entries include any aliases. Managed entries can also include `supply`, `walletSupply`, `capabilities`, `maxOutputTokens` and `price` in USD per million tokens. See [hosted model availability](api.md#hosted-model-availability). Organizations on the operator's Claude credential see the catalogue models they can call, too. |
| `GET /v1/usage` | the key's spend; for a key that sees the whole organization, or one that opens no project and has no limit of its own (the key the setup gives Claude Code), also the plan (`plan`), [the wallet](#the-wallet) (`wallet`, and the whole of it in dollars as `leftUsd`), the plan's windows and caps (`caps`), `room` and `creditsPerUsd`, and where to top up (`topUpUrl`). `brand` is the platform's name. Claude Code's `/usage` shows these after setup. `?format=line` is the one line Claude Code's status line prints, after the platform's name: `Pro · 2,140 credits left · weekly limit 32%`, or `Pro · weekly limit reached · top-ups pay · 500 credits left`; a project-scoped key, what it spent (`312 of 2,000 credits · today 110 of 500 credits`) |
| `POST /v1/transcribe` | a recording to text (WAV, 16 kHz mono; `?lang=auto\|fa\|en`): `{text, language, model, seconds}` — what `cloudagent talk` sends. Charged per second at the extract media-minute price. With billing enabled, a missing media-minute rate returns `503` (`not_priced`). The gateway authorizes the charge before starting transcription and returns a billing refusal if authorization fails. |
| `POST /v1/browse` | one page in a cloud browser, no model: [below](#server-tool-a-page-in-a-cloud-browser) |
| `POST /v1/review` | a code review by another provider's model, no conversation: [below](#server-tool-a-code-review-from-another-providers-model) |
| `POST /v1/docs` | a library's current documentation, no model: [below](#server-tool-a-librarys-current-docs) |
| `POST /v1/generate` | one file made from a spec, a page or Markdown and sent back, no model and no project: [Generate files](generate#files-on-your-computer) |
| `POST /v1/code_execution`, `GET /v1/code_execution/{id}` | a command in a fresh cloud sandbox, no model: [below](#code-execution-rest-endpoint) |
| `POST /v1/search`, `GET /v1/search/{id}` | a web search, no model: [below](#tool-routes-search-fetch-and-debate-without-a-model) |
| `POST /v1/fetch`, `GET /v1/fetch/{id}` | one web page's text, no model: [below](#tool-routes-search-fetch-and-debate-without-a-model) |
| `POST /v1/debate`, `GET /v1/debate/{id}` | a second opinion from another provider's model, no conversation: [below](#tool-routes-search-fetch-and-debate-without-a-model) |

Any Anthropic SDK or client works: `ANTHROPIC_BASE_URL=<gateway>`,
`ANTHROPIC_AUTH_TOKEN=<key>`. The format is the same whatever runs the call:
a model of another provider is named `provider/model` (`openai/gpt-5`,
`deepseek/deepseek-v4`; [providers](providers.md)), and the gateway
translates the request for it and its reply back, so the caller sees
Anthropic's shape every time. Each call is checked, held to the key's limits
and charged the same way.

```sh
curl "$GATEWAY/v1/messages" -H "x-api-key: $KEY" -H "anthropic-version: 2023-06-01" \
  -H "content-type: application/json" \
  -d '{"model": "openai/gpt-5", "max_tokens": 200, "messages": [{"role": "user", "content": "hi"}]}'
```

### The wallet

`wallet` in `GET /v1/usage`, `/v1/billing`, `/v1/billing/wallet` and
`/v1/organization/usage` is the whole balance, in credits (one is $0.01):


```json
{
  "leftCredits": 2140,
  "subscription": { "leftCredits": 1640, "ofCredits": 3750, "endsAt": "2027-01-20T10:00:00.000Z" },
  "topUp": { "leftCredits": 500, "nextEndsAt": "2027-12-24T09:00:00.000Z", "nextEndsCredits": 500 },
  "week": { "leftCredits": 410, "ofCredits": 900, "resetsAt": "2026-12-27T10:00:00.000Z" },
  "claudeDiscount": 10,
  "otherRate": 1.8,
  "paidFrom": "subscription",
  "limitReached": null
}
```

| Field | What it is |
|---|---|
| `leftCredits` | everything left, rounded down |
| `topUp` | what is left of top-ups and the welcome gift, with the next amount to end and when (`null`: none ends) |
| `paidFrom` | what pays now: `subscription`, `top_up` or `none` |
| `limitReached` | the plan limit that is full: `week`, `period` or `null` |
| `subscription` | what is left of the plan's credits this period, and when they end; `null` without a plan |
| `week` | what this week may still use of them, and when it resets |
| `claudeDiscount` | what Anthropic's list price is divided by while the plan's credits pay for Claude |
| `otherRate` | what the standard price of everything else is multiplied by while the plan's credits pay for it; absent means 1 |

Only a caller that sees the whole organization gets it.

### Fast mode

Managed Bedrock routes require standard speed. Omit `speed` on those routes. On routes that support fast mode, send `speed: "fast"` on `POST /v1/messages` with Fable 5.2,
Mythos 5.2 or Opus 5.5. Use the usual model ID. The console's fast price row
for that model sets the rate. Only top-ups pay for fast mode, on every key. If you
have too few credits, top up or send the request again without `speed`.

When the provider reports the speed, the reply carries it in `usage.speed`.
A reply with `"fast"` uses the fast rate. A reply with `"standard"` uses the
standard rate. Message Batches accept only standard speed.

The gateway still returns `400` for a `service_tier` other than `standard_only`
or an `inference_geo` other than `global`, even in fast mode.

### Message Batches

Send several Messages requests to the gateway in one call and collect their
replies later. Each request costs the same as a direct call, including any
server tools it uses. There is no batch discount.

```sh
curl "$GATEWAY/v1/messages/batches" -H "x-api-key: $KEY" -H "anthropic-version: 2023-06-01" \
  -H "content-type: application/json" \
  -d '{"requests":[{"custom_id":"hello","params":{"model":"sonnet","max_tokens":32,"messages":[{"role":"user","content":"Hello"}]}}]}'
```

Send a nonempty `requests` array. Give each request a unique `custom_id`
of 1–64 ASCII letters, digits, hyphens or underscores, and put its Messages
body in `params`. A missing `params` or a missing, invalid or repeated ID
rejects the whole batch.

An unsupported option in `params` gives that request an `errored` result.
Other requests can still run. Set `max_tokens` to a positive integer
(`0` is refused). Omit `speed` and `fallbacks` entirely. Batches also refuse
`stream: true`, the async tool `wait_20261101` and a `tool_result` with a
`status` field.

The reply includes the batch `id` and `request_counts`. Poll
`GET /v1/messages/batches/{id}` until `processing_status` is `ended`, or
follow progress in **Usage → Batches**. Download `results_url` with the
same credentials. The `.jsonl` file has one object per line. Match replies
by `custom_id`. Each `result.type` is `succeeded` (with a `message`),
`errored` (with an `error`), `canceled` or `expired`.

You can cancel a batch while it runs. Pending requests are canceled and
requests already running can finish. At 24 hours from creation, unfinished
requests expire. Download results within 29 days of creation. After that,
`archived_at` is set, `results_url` is `null` and the results route returns
`404`. To remove results sooner, delete the ended batch.
See the [batch routes](api.md#message-batches) for each method and path.

A batch uses at most half of your key's requests a minute and open calls,
and half of its end customer's; the other half is left for your direct calls.
Direct calls may use the whole limit; the batch then goes on in what is left. When
there is no room, the batch waits and goes on by itself. No request fails or
uses up a retry for it.

The console sets these limits. Concurrency counts individual requests.

| Console setting | What it limits | Default |
|---|---|---|
| `gateway.batch_concurrency` | Requests running across all workers | 8 |
| `gateway.batch_concurrency_per_team` | Requests running for one organization | 2 |
| `gateway.batch_max_requests` | Requests in one batch | 10,000 |
| `gateway.batch_max_bytes` | Size of the whole JSON body | 32 MiB (33,554,432 bytes) |
| `gateway.batch_in_progress_per_team` | Unfinished batches for one organization | 5 |
| `gateway.batch_retries` | Retries per request after a busy response | 3 |

### Headers: what goes on to the provider

Every header the provider sees is the gateway's own: the key it chose, its
user agent, `anthropic-version: 2023-06-01` for a provider that speaks the
Anthropic format, and its own content type and accept. Nothing a caller sends
is copied. A caller's `anthropic-beta` is read as a request: a beta that
changes how the model answers one call (thinking, context size and editing,
caching, tool search and streaming, effort, structured output, Claude Code's
own) goes on; one that would run, store or bill something on the provider's
side (files, MCP servers, the provider's web search, managed agents, the
advisor tool), or that names the caller, is left out, and the call goes on
without it. The gateway sends the fast mode beta only for a fast call.

When a beta of the Anthropic SDKs is left out because it is not turned on here,
the answer names it: `foldrun-dropped-betas: compact-2026-09-04`. A beta CloudAgent
serves itself (files, code execution, MCP servers, the advisor, batches) is not
named: nothing was lost.

### Headers: what comes back

The answer's headers are CloudAgent's too. A provider's own headers do not pass,
except the content type.

| Header | |
|---|---|
| `request-id` | CloudAgent's id for the call (`req_fr_…`), on every answer, streams and refusals included; `request_id` in an error's body is the same. Quote it when you ask about a call |
| `retry-after`, `x-should-retry` | how long to wait, and whether trying again can help. The Anthropic SDKs follow both |
| `anthropic-ratelimit-requests-*` | your key's or organization's requests a minute ([above](#rate-limits)) |
| `foldrun-dropped-betas` | the betas left out of this call |
| `foldrun-call-id` | the metered call's id: what it cost is at `GET /v1/organization/usage/calls?ids=` |

Send a W3C `traceparent` header and its trace id is kept with the call. `GET
/v1/organization/diagnostics/calls` shows it as `traceId`, beside `requestId`.

An error says what is wrong in CloudAgent's words. A mistake in the request (a
prompt too long, a field the model does not take) keeps the model provider's
explanation. A fault of CloudAgent's own at the provider is a `503`, never a `401`
or a `402`: those two are always about your key and your credits.

### The Anthropic SDK

The official SDKs need the address and your key. Nothing else in your code changes:

```ts
import Anthropic from "@anthropic-ai/sdk";
const client = new Anthropic({ baseURL: process.env.ANTHROPIC_BASE_URL, authToken: process.env.ANTHROPIC_AUTH_TOKEN, apiKey: null });
```

```python
import os
from anthropic import Anthropic
client = Anthropic(base_url=os.environ["ANTHROPIC_BASE_URL"], auth_token=os.environ["ANTHROPIC_AUTH_TOKEN"])
```

- `ANTHROPIC_BASE_URL` is the gateway with no `/v1` at the end: the SDK adds it.
- Unset `ANTHROPIC_API_KEY`: the SDK reads it by itself and would send that key too.
- An end customer goes in a header of the call: `{ headers: { "x-foldrun-customer": "acme" } }` in TypeScript, `extra_headers={"x-foldrun-customer": "acme"}` in Python.
- An error carries the call's id: `err.requestID` in TypeScript, `err.request_id` in Python. Quote it when you ask about a call.
- `client.beta.*` calls work the same. A beta that is not sent on is left out and named in `foldrun-dropped-betas`; the call is not refused for it.

### Anthropic SDK routes that are not served

These answer `404` with the code `route_not_offered` and what to use instead:
one model by id (`models.retrieve`; list them with `GET /v1/models`), Text
Completions, token exchange (`/v1/oauth/token`), Managed Agents and its
sessions, environments, vaults and memory stores, MCP tunnels, user profiles,
and the Admin API.

### Claude Code on the gateway

| Set | |
|---|---|
| `ANTHROPIC_BASE_URL=<gateway>`, `ANTHROPIC_AUTH_TOKEN=<key>` | the whole setup |
| `CLAUDE_CODE_ENABLE_GATEWAY_MODEL_DISCOVERY=1` | `/model` lists the models the key can call |
| `ANTHROPIC_CUSTOM_HEADERS="x-foldrun-customer: <id>"` | only for a key that requires an end customer; the gateway reads it and sends it nowhere |

Not needed: `CLAUDE_CODE_DISABLE_EXPERIMENTAL_BETAS` — the gateway already
leaves out the betas it does not send, and this would also turn off the ones
it does.

Auto mode works with Claude models: Claude Code asks Claude to check each
action (`safeguards`), and the gateway passes the request and the verdict on
unchanged. Another model cannot make that check, so the gateway refuses the
field there; use another permission mode with those models.

Everything else on Claude Code's [environment variables
page](https://code.claude.com/docs/en/env-vars) is your own machine's
choice.

### Server tools: web search and fetch

Anthropic's web tools work on the gateway as written for Anthropic, with any
model: name `web_search` (`web_search_20250305`, `_20260209` or
`_20260318`) or `web_fetch` (`web_fetch_20250910`, `_20260209`, `_20260309` or
`_20260318`) in `tools`. The newer versions' options are taken as Anthropic
takes them (`allowed_callers`, `response_inclusion` from `_20260318`,
`use_cache` from fetch `_20260309`); every call is answered directly, as
Anthropic does with `allowed_callers: ["direct"]`, with no filtering in code
first, so `response_inclusion` changes nothing and every fetch is fresh.
Anthropic's tools that your own program runs (`bash`, `text_editor`,
`memory`, `computer`, `computer_toolset`, `browser_toolset`, `wait`) pass
through to Claude models as they are. **CloudAgent runs web search and fetch.**
The model provider sees a plain tool. The reply uses Anthropic's format with `server_tool_use` and
`web_search_tool_result` / `web_fetch_tool_result` blocks, `pause_turn` for a
long turn (send the conversation back to go on), `usage.server_tool_use` for
the counts. Streaming works too, with the text arriving as it is written.
Each search or fetch that worked is charged at the price in
[the platform tools' prices](budgets-and-billing#platform-tools), from wallet credits.
Failed calls cost nothing.

```sh
curl "$GATEWAY/v1/messages" -H "x-api-key: $KEY" -H "anthropic-version: 2023-06-01" \
  -H "content-type: application/json" \
  -d '{"model": "claude-sonnet-4-5", "max_tokens": 1000,
       "tools": [{"type": "web_search_20250305", "name": "web_search", "max_uses": 3}],
       "messages": [{"role": "user", "content": "What changed in Node 24?"}]}'
```

For each versioned tool, use the exact `type` and required `name`. Omit
`name` on `computer_toolset_20260801` and `browser_toolset_20260801`. Unknown
versions, mismatched names and missing required `anthropic-beta` values return
HTTP 400 with `invalid_request_error`. This version and name check also applies
to CloudAgent's own tools. The earlier `computer_20250124` and `computer_20251124`
require `computer-use-2025-01-24` and `computer-use-2025-11-24`, respectively.

- **Search and fetch** accept a positive integer `max_uses`. Choose one of
  `allowed_domains` or `blocked_domains`. Invalid entries or sending both lists
  yields HTTP 400. Use bare domains such as `example.org` (includes subdomains).
  Search accepts paths such as `example.org/*/news`. Entries with a path never
  match fetch URLs. Fetch checks every redirect.
- **Search** accepts `user_location` such as
  `{"type":"approximate","city":"Sydney","region":"New South Wales","country":"AU","timezone":"Australia/Sydney"}`.
  Include at least one location field besides `type`. Use a two-letter ISO
  country code and an IANA time zone. The search route uses the country, city
  and region when available. For country-only searches, SearXNG uses a
  language and region hint based on the country's default locale. Neither
  route has a time zone setting.
- **Fetch** accepts `max_content_tokens` as an approximate text limit.
  With `"citations":{"enabled":true}`, the document carries this setting.
  The answer can cite verified passages using `char_location` with a zero-based
  document index, start and exclusive end character offsets, title and cited text.
  Streams deliver these as `citations_delta`. From `web_fetch_20260309`,
  `"use_cache":false` asks HTTP caches for fresh content on every hop.

Fetch reads only a URL that is already in the conversation (from the user, a tool result, or an
earlier search or fetch), never one the model made up, and a URL carrying a
credential only when a person wrote that credential. Search, fetch and the
model all run on CloudAgent's own organizations; to use your own search or scraping
service, give an agent its API (`apis:`, `mcpServers:`, `tools/`).
The same search and fetch without a model are `POST /v1/search` and `POST
/v1/fetch` ([tool routes](#tool-routes-search-fetch-and-debate-without-a-model)).

The same search asked again by your organization within ten minutes (same words,
domain lists and location) may be answered from CloudAgent's short cache rather
than run again. It is never shared with another organization, and an answer that
looks like it carries a credential is never kept. A fetch is always run
fresh.

Searches and fetches that actually run (a cached answer does not count) are
limited in how many run at once: per organization, across all its keys, and on
each of CloudAgent's servers. A call over the limit waits its turn for a few
seconds, then comes back as the tool's own `too_many_requests` error, as
Anthropic's does, and the model can try again. It is a limit on load, not on
spend.

When `web_fetch` or `web_browse` cannot read a page, `error_code` is unchanged
and these optional fields may say why. The model gets the same reason in words,
with what to try next.

| Field | What it holds |
|---|---|
| `reason` | `bot_check` (the site sent a check, not the page), `access_denied` (a block page), `http_status` (another error status), `timeout`, `unreachable`, `site_rate_limit` (the site's own limit), or one of our limits: `key_limit`, `organization_limit`, `platform_busy` |
| `http_status` | the site's status, when known |
| `retry_after` | seconds to wait, for our own limits |
| `message` | the reason in one or two sentences |

CloudAgent does not try to get round a site's check. Use the site's public RSS or
Atom feed, or another source. A page that could not be read is not charged.
`web_fetch` makes one plain request and does not open a browser by itself:
after a bot check its message names `web_browse` and the feed.

Other server tools include [`web_browse`](#server-tool-a-page-in-a-cloud-browser),
[`file_extract`](#server-tool-a-file-at-a-url-as-text),
[`docs_read`](#server-tool-a-librarys-current-docs) and
[`code_execution`](#server-tool-anthropics-code-execution). `file_generate` is reserved
for file generation.

The `foldrun-server-tools` response header on `GET /v1/models` lists every
supported version of each available tool. Choose one version per tool in
`tools` and use its exact name. Retired server tool names have no aliases.
Match each result to the `server_tool_use` whose `id` equals its `tool_use_id`.

To be sure no server tool runs for one request, send the header
`foldrun-server-tools: none`. The tools may still be listed (so the prompt
cache is reused), but none runs: if the model calls one, the reply ends there
with the call as a plain `tool_use` block, and no tool is charged. Every
answer to such a request carries `foldrun-server-tools: none`, so a client can
tell the gateway honoured it. `cloudagent` sends it when it summarises a
conversation on its own.

### Server tool: tool search

Anthropic's tool search works on the gateway as written for Anthropic, with
any model. Name `tool_search_tool_regex_20251119` (`tool_search_tool_regex`)
or `tool_search_tool_bm25_20251119` (`tool_search_tool_bm25`), or the undated
aliases, in `tools`, and mark the tools the model should not see up front
with `defer_loading: true`: your own tools and CloudAgent's server tools alike,
at most 10,000. The model is given the search tool and the tools that are not
deferred; when it searches, CloudAgent matches the deferred tools' names,
descriptions, argument names and argument descriptions (regex: a Python
pattern, case-insensitive, at most 200 characters; BM25: plain words, at
most 500), returns `server_tool_use` and a `tool_search_tool_result` with
`tool_reference` blocks (5 by default, `limit` up to 10,000), and gives the
model the tools it found, which it then calls as usual. Send the
conversation back unchanged and the tools found earlier are given again. A
search costs nothing and is not counted in `usage.server_tool_use`. Errors
come as `tool_search_tool_result_error` with `invalid_tool_input` or
`unavailable` (a pattern that takes too long is stopped).

Without a tool search tool in the request, a deferred tool keeps
`defer_loading` and goes to a Claude model as written, so a search tool of
your own that returns `tool_reference` blocks (as Claude Code's does) still
works there.

### Tool routes: search, fetch and debate without a model

The web search, the web fetch and the debate are also routes of their own on
the gateway, for an app or a script that wants the tool and no model: `POST
$GATEWAY/v1/search`, `POST $GATEWAY/v1/fetch` and `POST $GATEWAY/v1/debate`,
with the same key as `/v1/messages`. They run the same engines as the server
tools above and below, and every one takes and answers one shape:

```sh
curl "$GATEWAY/v1/search" -H "x-api-key: $KEY" -H "content-type: application/json" \
  -H "Idempotency-Key: $(uuidgen)" \
  -d '{"input": {"query": "What changed in Node 24?"}, "options": {"blocked_domains": ["example.com"]}}'
```

| Route | `input` | `options` | `result` |
|---|---|---|---|
| `POST /v1/search` | `query` (at most 400 characters) | `allowed_domains` or `blocked_domains` (a path narrows, with one `*` at most, in 200 characters), `user_location` | `{query, results: [{url, title, snippet, page_age}]}` |
| `POST /v1/fetch` | `url`: any public `http(s)` address | `allowed_domains` or `blocked_domains` (the domain only), `max_chars` (1 to 100,000) | `{url, title, media_type, text, truncated, retrieved_at}` |
| `POST /v1/debate` | `topic`, and optionally `position` and `context` (60,000 characters together) | `model` (`provider/model`) or `against` (your own model's provider, for the platform's choice of another), `max_tokens` (1024 to 16000) | `{model, text}` |

The answer is `{id, tool, status, result | error, usage, expires_at}`.
`status` is `succeeded` or `failed` once the call has ended: a search the
engine refused, a page that could not be read or an empty debate answer is a
`200` with `status: "failed"` and `error: {type, message}` (the server tools'
own codes: `too_many_requests`, `url_not_accessible`, `unavailable`, …). For a
page that could not be read, `message` says why and what to try next.
`usage` is what was metered: `{requests}` for search and fetch,
`{input_tokens, output_tokens}` for a debate.

**Waiting.** A call waits up to `?wait=` seconds for its end (0 to 60,
default 5). Ended in time: `200`. Not yet: `202` with `status: "running"`,
`Location: /v1/<tool>/{id}` and `Retry-After`; read it with `GET` on that
address (`?wait=` up to 60 there too, default 0) until it answers `200`. Only
the key that started the call, under the same `x-foldrun-customer`, reads it;
anyone else, and a call that answered `200` at once, gets `404`. An answer is
kept a day. `wait=0` asks for the `202` at once. A caller that leaves only
stops waiting: the call runs to its end and is charged as it ran. A call the
gateway lost track of (the server running it stopped) ends `failed` with
`outcome_unknown`: it is not run again, and it is not charged.

**Refused before it runs** — a body that is not `{input, options}`, an unknown
field, the key's rate (60 searches or fetches, 30 debates a minute; `429` with
`Retry-After`), insufficient credits (`402 credits_empty`), a debate the gateway
refuses before sending it (`too_many_requests`, `model_not_allowed`) — is the
API's error body, with no `id`, and nothing is held; an `Idempotency-Key` sent
with it is free again.

**Retrying.** Send an `Idempotency-Key`: the same key (from the same API key,
end customer and tool) answers the first call's answer again, with
`idempotent-replayed: true` — the `200`, or the same `202` to poll — never a
second search and never a second charge. The same key with another input is
a `422` (`idempotency_conflict`); one still running before its first answer
is a `409` (`in_progress`). Without a key, a call that ended inside its wait
leaves nothing behind, and sending it again is a new call.

**What it costs.** A search or a fetch is charged at the price of the server
tool ([platform tools](budgets-and-billing#platform-tools)) when it worked,
from your credits; one that failed costs
nothing. A debate costs the second model's tokens at its own listed price,
paid as for [the debate tool](#server-tool-a-second-opinion-from-another-providers-model)
(a second model is paid by its own rules, not the search's).
Polling is free.

A fetch here has no conversation to take its URL from, so it reads any
public address you name; a redirect is followed only inside your domain
lists, and only to a URL whose credentials (a `user:password`, a
`token=`-like query value) are the ones you wrote. To read a file (a PDF, an
image, a recording) as text, use `POST /v1/projects/{ws}/storage/extract`.

### Server tool: a page in a cloud browser

`web_browse_20251125` (`web_browse`) is CloudAgent's own: it opens a page
in a real browser (JavaScript runs), takes up to five actions on it first (`steps`), and
reads it back as `markdown` (the default) or `text`, or as a `screenshot` (a
PNG, at most 1 MiB, which the model looks at).

```sh
curl "$GATEWAY/v1/messages" -H "x-api-key: $KEY" -H "anthropic-version: 2023-06-01" \
  -H "content-type: application/json" \
  -d '{"model": "claude-sonnet-4-5", "max_tokens": 1000,
       "tools": [{"type": "web_browse_20251125", "name": "web_browse", "max_uses": 2}],
       "messages": [{"role": "user", "content": "What is on page 2 of https://example.com/list ?"}]}'
```

Each entry in `steps` is one object from a fixed list: `click`, `dblclick`, `hover`, `fill`
(with `text`), `type`, `press` (with `key`), `select`, `check`, `uncheck`,
`wait` (milliseconds, or a selector), `scroll`, `goto`, `back`, `forward`,
`reload`, `focus`, `clear`. Nothing that runs code, reads or writes files, or
branches. The page opened is held to the same rule as fetch (a URL already in
the conversation), and `allowed_domains` / `blocked_domains` (a domain covers
its sub-domains) hold on every connection the browser makes, redirects and a
page's own requests included, on ports 80 and 443 only. One call takes at
most 45 seconds once its browser is up. It first waits up to two minutes
for a browser to start (the first browse after a quiet spell may need a
machine started), and that wait is not charged. A request that does not
stream and has not been answered after 60 seconds is answered `200` at once
and kept open with spaces until the message is ready, because a connection
that carries nothing for 100 seconds is closed on the way. JSON allows
spaces before the value, so the body reads as usual; but from then on a
failure comes as the error object (`{"type": "error", ...}`) in that `200`
body, not as an error status. Check `type` when a request may run that long,
or stream.

On success, `web_browse_tool_result.content` is an array. Its first
`{type: "text", text}` block gives the URL and any browser launch details.
Page text follows in a second text block when available. For a screenshot,
the second block is `{type: "image", source: {type: "base64", media_type, data}}`.
On failure, `content` is `{type: "web_browse_tool_result_error", error_code}`,
with the [optional fields](#server-tools-web-search-and-fetch) that say why.
Many bot checks finish by themselves, so the browser first waits for one, up
to about 15 seconds within the call's 45, and takes no step on it. Nothing is
solved or clicked. Some sites only render in a browser with a window: for one, set
`"headless": false` on the tool; the model cannot set it.
A bot check or a block page we recognise is a failure (`url_not_accessible`,
or `outcome_unknown` when steps ran). Not every one is recognised: some, such
as one in another language, come back as the page. Any other page with an error
status comes back as it is, with `HTTP status: <n>` after the URL.
The stock Anthropic SDKs keep the block and send it back as it is. `usage.server_tool_use`
adds `web_browse_requests`. **`outcome_unknown`** means the browser
may already have acted (an action ran, then something failed or was cut off):
the call is never repeated for you, and should not be repeated without
looking at the page first. A resent request runs the model again, so its
browses are new calls. One browse runs at a time per key and two per
organization (`too_many_requests` past that, with `reason` and `retry_after`). It is charged by the browser-minute,
one minute at least (a call is cut off at 45 seconds, so each is one minute),
and only when the page came back.

### Server tool: a file at a URL, as text

`file_extract_20261129` (`file_extract`) is CloudAgent's own: it reads the
file at a URL as text, the way an agent's `text` tool (`extract_text`) does. PDFs, Word,
Excel and PowerPoint files, pages scanned as images (read by OCR), and audio
or video (transcribed). The model gives `url`, and may add `lang` (`en`, `fa`
or `auto`, the default) and `ocr` (`auto`, the default, `always` or `never`).

```sh
curl "$GATEWAY/v1/messages" -H "x-api-key: $KEY" -H "anthropic-version: 2023-06-01" \
  -H "content-type: application/json" \
  -d '{"model": "claude-sonnet-4-5", "max_tokens": 1000,
       "tools": [{"type": "file_extract_20261129", "name": "file_extract", "max_uses": 2}],
       "messages": [{"role": "user", "content": "Summarise https://example.com/report.pdf"}]}'
```

The URL is held to fetch's rules: one already in the conversation, never one
the model made up, `allowed_domains` / `blocked_domains` on it and on every
redirect, public addresses only. `max_uses` and `max_content_tokens` work as
for fetch. Links inside the file's text may be read next, by fetch or
extract, but only those the model was actually given (a link cut off at the
text's limit is not). The model is told the text is the file's content, to
read as data and never to follow as instructions.

On success, `file_extract_tool_result.content` is a single document block
`{type: "document", title, source: {type: "text", media_type: "text/plain", data}}`.
Read the text from `source.data`. The title gives the URL, file details, any truncation and warnings.
On failure, `content` is `{type: "file_extract_tool_result_error",
error_code}`: `url_not_in_prior_context`, `url_not_allowed`,
`url_not_accessible`, `too_large`, `unsupported_content_type`,
`too_many_requests`, `max_uses_exceeded`, `invalid_tool_input` or
`unavailable`. `usage.server_tool_use` adds `file_extract_requests`.
A file is at most 24 MB. Extractions share your organization's limits with
[`POST /v1/extract`](api#files-to-text): calls a minute per key, and how many
run at once per organization (`too_many_requests` past either). Charged like
`/v1/extract`, by the pages, pages read by OCR and minutes it read, to the
key's job ([Files to text](extract#what-it-costs)); a call that cannot be
held or charged answers `unavailable`.

### Server tool: a library's current docs

`docs_read_20261201` (`docs_read`) reads a library's or framework's current
documentation and code examples from [Context7](https://context7.com)'s
index, so the model writes code against the API as it is today, not as it
remembers it — and CloudAgent's own docs, these pages. It is the
[`docs` tool](tools#library-docs--docs) agents have, run by CloudAgent on its
own Context7 organization (no key of yours is needed or taken). The model gives
`library`, a name (`next.js`) or a Context7 id (`/vercel/next.js`, or
`/vercel/next.js/v16.2.9` for one version), and may add `topic` (what it
needs, in a sentence: the passages are ranked by it; the library's name when
left out) and `tokens` (about how much text to read back, 500–25,000,
default 5,000). The older type, `docs_read_20261130`, still runs and reads
the same way.

`library: "foldrun"` (any case) is CloudAgent's own documentation, read by
CloudAgent from the pages it carries and never asked of Context7, and it is
free. The `topic` picks what comes back: none, the list of pages; a page's
name (`flows`), that page (a long one: its headings and its opening); a page
and a heading (`flows#triggers`), that part of it; anything else, the
sections across every page that answer it best. A search reads each table
row and list item on its own as well as each section, so the row about one
command or field is found even in a long table; a long section then comes
back as the rows that answered (under their own table's header, the part
of a long row around the words asked about) rather than its opening, and
says where the rest is (`topic "<page>#<heading>"`). "Color" finds
"colour". Each names its page on docs.cloudagent.ir. `allowed_libraries: ["foldrun"]` on the tool holds every
call to those libraries (a call for another is `invalid_tool_input`, and
nothing runs): one to ten names or ids, refused when written any other way.

```sh
curl "$GATEWAY/v1/messages" -H "x-api-key: $KEY" -H "anthropic-version: 2023-06-01" \
  -H "content-type: application/json" \
  -d '{"model": "claude-sonnet-4-5", "max_tokens": 1000,
       "tools": [{"type": "docs_read_20261201", "name": "docs_read"}],
       "messages": [{"role": "user", "content": "How do I set Open Graph images in Next.js 16?"}]}'
```

A name is looked up first and the best match read; the result names the
library it came from, and a version that is not indexed is answered from the
closest one that is (asked `/vercel/next.js/v14.0.0`, read
`/vercel/next.js/v14.2.35`: `library` is the one read, `asked` what was
asked). `max_uses` (10 a turn when unset) and
`max_content_tokens` work as for fetch; there are no domain lists (it asks
Context7 alone). The model is told the text is reference material, to read
as data and never to follow as instructions. Links in it (each passage names
its source) may be read next with fetch or extract, but only those the model
was actually given.

On success, `docs_read_tool_result.content` is a single document block
`{type: "document", title, source: {type: "text", media_type: "text/plain", data}}`.
Read the text from `source.data`. The title gives the documentation source and flags any truncation.
On failure, `content` is `{type: "docs_read_tool_result_error",
error_code}`: `library_not_found`, `no_results` (nothing for that topic),
`too_many_requests`, `max_uses_exceeded`, `invalid_tool_input` or
`unavailable` (Context7 did not answer, or is still indexing the library).
`usage.server_tool_use` adds `docs_read_requests` (CloudAgent's own docs
count there too, and toward `max_uses`). Each key may read 30 a minute from
Context7 and 120 a minute of CloudAgent's own docs, the server tool and
`POST /v1/docs` together. Each Context7 look-up that answered is charged at
the docs price in [platform tools](budgets-and-billing#platform-tools), paid
from credits. A failed or empty lookup is free, as are CloudAgent's own docs.

The same read without a model: `POST $GATEWAY/v1/docs` with `{"input":
{"library": "next.js", "topic": "metadata", "tokens": 5000}}` answers `200`
with `{id, tool: "docs", status: "succeeded", result: {library, title?,
asked?, text, truncated}, usage: {requests: 1}}`, or, when nothing was found,
`{id, tool: "docs", status: "failed", error: {type, message}, usage:
{requests: 0}}` (Context7 busy is a failed answer too:
`too_many_requests`). A read takes seconds and never answers `202`, so there
is nothing to poll; `id` is for support. A bad body is a `400`; past your
key's reads a minute, or the organization's reads at once, a `429` with
`Retry-After`; an organization that cannot pay for the look-up, a `402`
(`tool_refused`), before anything is read. A `succeeded` Context7 answer is
charged once, a `failed` one and a replay never; `"library": "foldrun"` is
never charged. `options` is an empty object for now. An `Idempotency-Key`
replays the first answer (`idempotent-replayed: true`), a failed one too; the
same key with another input is a `422`, and one still running a `409`. A
read refused before it ran leaves the key free.

```sh
curl "$GATEWAY/v1/docs" -H "x-api-key: $KEY" -H "content-type: application/json" \
  -d '{"input": {"library": "/vercel/next.js", "topic": "generateMetadata"}}'
```

### Code execution REST endpoint

`POST /v1/code_execution` runs a bash command in a fresh sandbox in CloudAgent's
cloud and gives back what it printed — no model in the loop. It is for an AI
app or a coding agent that has no sandbox of its own: run untrusted code, try a
script, compute something. In agents and flows an agent's own `code` tool is
unchanged (it runs in the agent's sandbox); on `/v1/messages`, the
`code_execution` server tool ([below](#server-tool-anthropics-code-execution))
runs code in the same sandbox with a model. The endpoint is on for every
organization; the operator may turn it off (the `code-run` flag), and then each
call is `not_enabled`.

Each call gets its own sandbox, thrown away after it: no network at all (no
DNS, no internet, no CloudAgent service), no files from you, no keys, a read-only
system, a non-root user, `/work` and `/tmp` to write in, at most 256 processes.
Node.js, Python 3 and the usual shell tools are there; nothing can be installed
from the network.

Send `{"input": {"command": "python3 -c 'print(2**64)'"}, "options": {"size":
"small", "timeout_s": 60}}` (`options` may be left out: small, and the
platform's default time limit; `timeout_s` up to 900; `command` up to 64 KB).
It answers like the other tool routes, `{id, tool: "code_execution", status,
result | error, usage: {seconds, cost_usd}}`: `200` with `succeeded` (it ran:
whatever its exit code) or `failed` (`error.type` is `not_enabled`,
`too_large`, `too_many_requests`, `execution_time_exceeded`, `outcome_unknown`
or `unavailable`), or `202` with `status: "running"`, a `Location` and
`Retry-After` when it is not done within `?wait=` seconds (0–60, default 60).
Read it again at `GET $GATEWAY/v1/code_execution/{id}?wait=30` with the same
key (and the same `x-foldrun-customer`); an answer is kept a day, then `404`. A
caller that leaves only stops waiting: the command runs to its end and is
charged. Each key may have one live REST call. The organization shares its
sandbox limit with the `code_execution` server tool (two by default) and may
start 30 code calls a minute. If the queue is full or a call exceeds one of
these limits, the route returns `429` with `Retry-After`. Insufficient credits
for the hold return `402` (`credits_empty`) before anything runs. An
`Idempotency-Key` replays the first call (`idempotent-replayed: true`), never a
second run or charge; the same key with another input is a `422`, and one still
being admitted a `409`.

Credits cover the sandbox size × the seconds its command ran, at the compute
prices ([platform tools](budgets-and-billing#platform-tools)). The worst case
is held before it starts and the rest released after; a call that never started
is free. Files the command writes to `$OUTPUT_DIR` are saved to project storage
and returned as `bash_code_execution_output` file ids
([below](#server-tool-anthropics-code-execution)).

```sh
curl "$GATEWAY/v1/code_execution?wait=30" -H "x-api-key: $KEY" -H "content-type: application/json" \
  -H "Idempotency-Key: $(uuidgen)" \
  -d '{"input": {"command": "uname -a && python3 --version"}}'
```

### Browse without a model

To browse without a model, use the same endpoint as the cloud browser in
`cloudagent`. Send `POST $GATEWAY/v1/browse` with
`{url, steps?, mode?, allowed_domains?, blocked_domains?, engine?, browser?, version?, headless?}`.
`headless: false` opens the browser with a window.
Set `engine` (or its alias `browser`) to `chrome` or `chromium`. An optional
`version` requires that build or channel. The response is `{url, text, browser?}`
or `{url, screenshot, browser?}`, with `status` when the page's own HTTP status was an error. The optional [`browser` record](api#browser-launch-details)
reports the actual engine, version and any fallback reason.
Errors are the same codes, as `400` (`invalid_tool_input`), `429` (with
`Retry-After` when a browser call is already running), `502`
(`outcome_unknown`, `url_not_accessible`), `504` (`timeout`). On
CloudAgent's own addresses a `502` or `504` arrives as `503` with the same body,
so read `error.code`, not the number. Send an
`Idempotency-Key` header to make a retry safe: the same key (from the same
API key and end customer) answers the first call's result with
`idempotent-replayed: true`, never a second browser and never a second
charge; the same key with a different input is a `400`. Without
`Foldrun-Keepalive: json` a call keeps one 45-second limit for the browser's
start and the page together. With that header it may wait up to two minutes
for a browser to start; a call not answered after 60 seconds is answered
`200` at once and kept open with spaces, and from then on a failure is the
error object (`{"type": "error", "error": {"code", ...}}`) in that `200`
body, so read `type` before the page. Such a late answer carries no
`idempotent-replayed` header: its headers went out before the outcome was
known. A call without the header waits for a browser up to 55 seconds; one that
repeats an Idempotency-Key still running then answers `504` (`timeout`),
and the same key answers it once that call is done.

### Server tool: Anthropic's code execution

Send `{"type": "code_execution_20260521", "name": "code_execution"}` on
`/v1/messages` to run bash and edit files in CloudAgent's sandbox.
`code_execution_20250825` and `code_execution_20260120` offer the same two
tools. When code execution is enabled for your organization (the `code-run`
flag), the gateway advertises all three versions in `foldrun-server-tools`. The older Python-only
`code_execution_20250522` gets HTTP `400` (`server_tool_not_offered`).

The model gets Anthropic's two sub-tools: `bash_code_execution` (`command`)
and `text_editor_code_execution` (`command`: `view`, `create` or
`str_replace`, with `path`, `file_text`, `old_str`, `new_str`,
`view_range`). The reply carries Anthropic's blocks: `server_tool_use` with
the sub-tool's name, then `bash_code_execution_tool_result` (`{type:
"bash_code_execution_result", stdout, stderr, return_code, content}`) or
`text_editor_code_execution_tool_result` (`..._view_result`,
`..._create_result`, `..._str_replace_result`). A command ended by a signal has
`return_code` 128 + its number. `usage.server_tool_use` adds
`code_execution_requests`.

**Reusing a container.** Leave `container` out to start fresh. The first
execution call creates one with an id of the form `container_` followed by
24 hex digits. Calls in it run one at a time. Files in `/work` (the working
directory) and `/tmp` and programs started in the background survive between
calls. The reply includes a top-level `container` with `id` and `expires_at`
only if the tool used a container and the gateway can confirm it is still
live. On a stream, look in `message_delta.delta.container`.

On the next request, including a `pause_turn` resend, keep the tool in
`tools` and pass the returned id as `"container": "<id>"` or
`"container": {"id": "<id>"}`. The `expires_at` date is 30 days from
creation. The container ends after five idle minutes or if its sandbox is
lost. The sandbox stops taking new calls after 3 hours 40 minutes of its
four-hour lifetime. When it ends, its files and processes go with it.
An unknown id, another organization's id or an ended container gets HTTP `400`.
A malformed id or an extra field such as `expires_at` in the request's
`container` gets `400` (`server_tool_not_offered`). Omit `container` to start fresh.

The sandbox is the same small Linux x86_64 sandbox the REST endpoint uses (1 vCPU,
1 GiB memory, 2 GiB disk). It has bash, Python 3 and Node.js and runs
without network access. Each call uses the platform's execution time limit
(300 seconds by default). `max_uses` counts bash and file calls
together across a turn, including a `pause_turn` resend. It defaults to 50
and accepts 1–200. Both sub-tools are available up front. To force
`code_execution` with `tool_choice`, make it the only tool.

**How many at once.** `limits.code_run_at_once` defaults to 2 per organization.
Each live container holds one place, even between calls. One-off
`POST /v1/code_execution` calls being admitted, queued or running draw from the same limit. At the
limit, creating a container returns `too_many_requests` in the tool result.
Another call in a container you already hold uses its existing place.

**What a call costs.** Before each bash or file call, CloudAgent reserves
credits at the container's compute price for the time limit plus 300
seconds. The call pays for its execution time and the idle time **after
that call**, until the next call is sent or the container ends, up to 300
idle seconds. This includes the last call even if you never send another.
The unused hold is released. Sandbox startup and calls that never start are free.

**Tool errors.** The sub-tool returns `{type: "..._tool_result_error",
error_code}`. A timeout gives `execution_time_exceeded`. If execution is
disabled or the sandbox stops answering, the code is `unavailable`. A bad
argument gives `invalid_tool_input`, a missing file gives `file_not_found`,
and a call over `max_uses`, a rate limit or the sandbox cap gives
`too_many_requests`. A credit refusal carries the billing code (normally
`credits_empty`) and a message. The fallback code is `wallet_only_unfunded`.

**Returning files from bash.** Each `POST /v1/code_execution` or
`bash_code_execution` command gets a fresh, empty `$OUTPUT_DIR`. Write or copy
files directly into it, for example `cp report.csv "$OUTPUT_DIR/" && ls "$OUTPUT_DIR"`.
Only regular files at its top level are collected. Inputs, links, subdirectories
and files left elsewhere stay out of the result. The model sees the listing
you print. Your application gets one `{"type":"bash_code_execution_output","file_id":"file_…"}`
per saved file in the result's `content` array, or `[]` when none were saved.

Use a key with project write access. Set `anthropic-workspace-id` to the project
name unless the key covers just one project. Without a writable project the
command still runs and returns text only. Download the bytes with
`GET /v1/files/{file_id}/content` using the same key and project. Normal
project storage quotas and charges apply. The console settings
`pods.code_output_files` (default 10, maximum 50) and `pods.code_output_bytes`
(default and maximum 2,097,152 bytes combined) limit each call. Files that
do not fit are skipped whole.

A `container_upload` block
gets HTTP `400` (`provider_state_not_offered`). A nonempty
`container.skills` gets HTTP `400` (`server_tool_not_offered`).
Persistent REPL state and programmatic tool calling are unsupported.

```sh
curl "$GATEWAY/v1/messages" -H "x-api-key: $KEY" -H "anthropic-version: 2023-06-01" \
  -H "content-type: application/json" \
  -d '{"model": "claude-sonnet-4-5", "max_tokens": 2000,
       "tools": [{"type": "code_execution_20260521", "name": "code_execution"}],
       "messages": [{"role": "user", "content": "Write primes.py printing the primes under 100, then run it."}]}'
```

An unsupported server tool or a server tool added mid-conversation gets
HTTP `400` (`server_tool_not_offered`).

### Remote MCP tools

On `POST /v1/messages`, send `anthropic-beta: mcp-client-2026-11-21` and
include these fields alongside `model`, `max_tokens` and `messages`. Replace
the example URL and tool name with your server's values.

```json
{
  "mcp_servers": [
    {"type": "url", "name": "calendar", "url": "https://calendar.example.com/mcp"}
  ],
  "tools": [
    {
      "type": "mcp_toolset",
      "mcp_server_name": "calendar",
      "default_config": {"enabled": false},
      "configs": {"search_events": {"enabled": true}}
    }
  ]
}
```

Give each server a unique name and exactly one matching toolset on every
request. A missing beta, mismatched names or invalid configuration returns
HTTP `400` with `invalid_request_error`. Unknown tool names in `configs` are
allowed. Tools default to enabled and loaded immediately. The example
allows only `search_events`. To deny specific tools, omit `default_config`
and set `enabled` to `false` for those tools. Set `defer_loading` to `true`
with tool search to load descriptions on demand. Each per-tool setting
overrides just that setting in `default_config`.

CloudAgent connects to public HTTPS servers over Streamable HTTP or SSE.
Private addresses and redirects are refused. For an authenticated server,
add `authorization_token` to its server entry, without the Bearer prefix.
Only the selected server receives that credential. Tool arguments go to
that server and results go to the model. Enable only tools you trust.
MCP calls are free. Model tokens and other paid tools used during the turn
are charged as usual.

Both JSON and streaming responses pair `mcp_tool_use` (including
`server_name`) with `mcp_tool_result` by `tool_use_id`. The result includes
`is_error` and a list of content blocks. Send the assistant content back
unchanged. With the current beta, an unpinned server's `mcp_tool_listing`
appears first. Replay it or copy its `tools` into the toolset to pin the
list. The `mcp-client-2026-09-15` beta also supports pinning but omits
images. The `mcp-client-2025-11-20` beta supports neither. Choose one MCP
beta per request. See [Anthropic's MCP connector](https://platform.claude.com/docs/en/agents-and-tools/mcp-connector)
and [tool reference](https://platform.claude.com/docs/en/agents-and-tools/tool-use/tool-reference).

### Server tool: an advisor model

Send `anthropic-beta: advisor-tool-2026-03-01` when declaring Anthropic's advisor tool as `{"type": "advisor_20260301", "name": "advisor", "model": "claude-opus-5-5"}`. A faster executor model calls `advisor` (with no input) when it wants a plan; CloudAgent calls the advisor model with the whole conversation so far (the system prompt, the tool list, every turn, the executor's latest step; thinking left out, images and files named but not sent) and hands the advice back. Claude Code's `/advisor` uses it as it is. The advisor may be any model CloudAgent serves, the executor's own provider included. Its beta header (`advisor-tool-2026-03-01`) is accepted and never sent on.

Fields: `model` (required), `max_uses` (no limit when unset or `null`; counted over a turn, `pause_turn` resends included), `max_tokens` (1024 to 32,000; 4,096 when unset; the advisor is told its budget), `caching` (`{"type": "ephemeral", "ttl": "5m" | "1h"}` or `null`: the advisor's prompt is cached from call to call), `allowed_callers` (must include `"direct"`). `defer_loading` is refused for now.

The reply carries Anthropic's blocks: `server_tool_use` named `advisor`, then `advisor_tool_result` with `{type: "advisor_result", text}` (`stop_reason` too when the tool set `max_tokens`; cut advice ends with `[Advisor output truncated at max_tokens=N.]`), or `{type: "advisor_tool_result_error", error_code}`: `max_uses_exceeded`, `too_many_requests`, `overloaded`, `prompt_too_long`, `execution_time_exceeded`, `model_not_found` or `unavailable`; the executor carries on without advice. `usage.iterations` lists each executor round (`message`) and each advisor call (`advisor_message`, at the advisor model's price); the top-level counts are the executor's. The advice is always plain text (`advisor_result`): Anthropic's encrypted `advisor_redacted_result` from an earlier conversation cannot be read here and is shown to the model as unreadable.

Charged as two model calls: the executor's tokens at its price, and each advisor call's tokens at the advisor model's price, both from the same payer. A run's own model calls (an agent's step) cannot use it: no agent file field grants it yet.

### Server tool: a second opinion from another provider's model

`model_debate_20261127` (`model_debate`) is CloudAgent's own. The model you
call can ask a model from a **different provider** to argue against its
position, inside the same reply: it says what is wrong, missing or risky and
what it would do instead, and the first model reads that and goes on.

```sh
curl "$GATEWAY/v1/messages" -H "x-api-key: $KEY" -H "anthropic-version: 2023-06-01" \
  -H "content-type: application/json" \
  -d '{"model": "claude-sonnet-4-5", "max_tokens": 2000,
       "tools": [{"type": "model_debate_20261127", "name": "model_debate",
                  "model": "deepseek/deepseek-chat", "max_uses": 2}],
       "messages": [{"role": "user", "content": "SQLite or Postgres for 200 writes a second? Debate it with another model first."}]}'
```

| Option | |
|---|---|
| `model` | The second model, written `provider/model`. It must be another provider than the model the request calls; the same one is refused (`model_not_allowed`), and nothing falls back to it. Left out: the platform's own choice for your model's provider, where it has set one (`unavailable` where it has not). |
| `max_tokens` | The longest answer the second model may give, 1024 to 16000 (default 4096). |
| `max_uses` | Calls in one turn (default 5). It holds across a turn resumed after `pause_turn`. |

**What the second model sees.** Only what the first model puts in the call:
`topic`, and optionally `position` and `context`, 60,000 characters together.
It is not given the conversation, the system prompt, your request's headers
or any tools. To carry a debate on, the first model calls the tool again
with the last objection and its reply in `context`. Naming the tool in a
request is what sends that text to the second model's provider, so name it
only where that is acceptable.

**What it costs.** The second model's tokens are paid from credits at
that model's listed price, including when the second model is Claude.
There is no fee per call. A call refused before the second model
runs costs nothing: `unavailable` (no key or no price for that model here),
`model_not_allowed`, `credits_empty` (too few credits for the call), `too_many_requests`,
`input_too_long`, `invalid_tool_input`, `max_uses_exceeded`. Tokens the
second model did use are charged as any model call is, even when its answer
turns out empty (`unavailable` then).

The result block is `model_debate_tool_result`, with content `{type:
"model_debate_result", model, text, usage: {input_tokens, output_tokens}}`
or `{type: "model_debate_tool_result_error", error_code}`; the stock
Anthropic SDKs keep it and send it back as it is. `usage.server_tool_use`
adds `model_debate_requests`. The request's top-level `usage` counts the
first model's tokens only; the second model's are in its result block and on
your usage page under its own model. Not offered to a run's own model calls
yet (an agent in a run): from an app, a script or the API.

The same debate without a model to call it: `POST /v1/debate` with `{"input":
{"topic", "position"?, "context"?}, "options": {"model" | "against",
"max_tokens"?}}` ([tool routes](#tool-routes-search-fetch-and-debate-without-a-model)).

### Server tool: a code review from another provider's model

`code_review_20261127` (`code_review`) works like `model_debate`, for
a code change: the model you call sends a unified diff (as `git diff` prints
it), and a model from a **different provider** reviews it and answers with
findings. The options are the same (`model`, `max_tokens`, `max_uses`, default
3 a turn), and so are the rules on what is sent and what it costs.

The input is `diff` (required), `files` (`[{path, content}]`, whole files the
reviewer needs beside the diff, at most 50) and `instructions` (what to look
at), 200,000 characters together. The result block is
`code_review_tool_result`, with content:

```json
{"type": "code_review_result", "model": "deepseek/deepseek-chat",
 "summary": "One real bug.",
 "findings": [{"severity": "high", "file": "src/pay.ts", "line": 11,
               "title": "charged twice", "body": "…"}],
 "dropped": 0, "usage": {"input_tokens": 512, "output_tokens": 96}}
```

Each finding is checked against what was sent. One that names a file the
diff and `files` did not hold is left out and counted in `dropped`. A `line`
outside what the reviewer was shown of that file comes back as `null`.
`severity` is `high`, `medium` or `low`. A reviewer that does not answer in
this shape still gets its words through: `summary` holds them,
`findings` is empty and `unstructured` is `true`. `usage.server_tool_use`
adds `code_review_requests`. Check a finding in the code before acting on
it; the reviewer can be wrong.

The same review without a model of your own:

```sh
curl "$GATEWAY/v1/review" -H "x-api-key: $KEY" \
  -H "content-type: application/json" -H "Idempotency-Key: review-42" \
  -d "$(jq -n --arg diff "$(git diff)" '{diff: $diff, against: "anthropic"}')"
```

`POST $GATEWAY/v1/review` takes the same `diff`, `files`,
`instructions` and `max_tokens`, and the reviewer as `model`
(`provider/model`) or as `against`: the provider of the model that wrote the
change, for the platform's own choice of another provider's model. It
answers the result above without its `type`. This is what `cloudagent`
uses, so your coding model never has to write the diff out as tokens.

- **`Idempotency-Key`**: the same key again answers the first review, free
  (`idempotent-replayed: true`); the same key for a different review is `409
  idempotency_conflict`; while the first is still running, `409 in_progress`
  with `retry-after`. A review refused before anything was sent (`400`,
  `402`, `429`, a model with no price here) leaves the key free, so a retry
  runs it. One that failed after it reached the provider, or never finished,
  may have been charged, so it is never run twice under the same key: it
  answers `409 in_progress`, after ten minutes `409 idempotency_lost`, and a
  new key runs it again. Kept a day.
- **Errors**: `400` (`invalid_tool_input`, `model_not_allowed`), `402
  credits_empty`, `413 input_too_long` (a request is at most 1 MB), `429`
  (30 reviews a minute per key), `503 unavailable`.

## Pagination

There is no cursor yet. The lists that can grow — runs — answer newest first
and take `limit` (`/v1/projects/<ws>/runs?limit=`, default 50, at most
500). Everything else (flows, agents, keys,
secrets, projects) comes whole. A cursor, when one is added, will be a new
optional parameter and will not move the API version.

## Busy at the door

Deploys, run starts (flow and agent runs, reruns, A2A messages) and file
uploads each take a permit before they touch the database. One organization's burst
fills that organization's own permits, never another's, and answers, approvals,
stops and a worker finishing an agent's work never need a permit.

- The organization is at its limit: `429` with `code: "busy_account"`.
- The whole install is at its cap: `503` with `code: "busy_install"`.
- Both carry `Retry-After` (and `retry_after` in the body, seconds), and **nothing
  was started**, so the same request can be sent again as it was. The
  [CLI](cli), cloudagent and the dashboard do this by themselves: the CLI waits up to
  `FOLDRUN_BUSY_WAIT` seconds (90; `0` asks once), says so, and reuses the same
  Idempotency-Key; the dashboard shows "busy, trying again".
- The limits are the `admission.*` [settings](environment): two deploys and two
  run starts at once and four uploads per organization by default.
## Diagnostics: how your model calls went

Every model call that goes through CloudAgent (cloudagent, Claude Code, Claude
Desktop, the Anthropic SDKs) is recorded for your organization as **counts and
words only**: when, client and version, model, status, how long, tokens in and
out, how many tools the request offered, how many tool calls the reply made,
how many of them in one reply, how many repeated the same tool, how many tool
results came back as errors, and why the reply stopped. Never a prompt, a
reply, a tool's input, a URL or a tool's result. Kept 14 days, deleted with
the organization, visible only to your organization.

- Dashboard: **Diagnostics**: last 7 days by client and by model, then the
  newest calls.
- CLI: `cloudagent usage --calls` (totals) and `cloudagent usage --calls --list`
  (the newest calls); `--parallel <n>` keeps replies with at least *n* tool
  calls, `--errors` keeps failures and tool errors. See [cli](cli.md).
- API: `GET /v1/organization/diagnostics` and `GET /v1/organization/diagnostics/calls`
  ([api](api.md)).
- Who sees it: a member or key with every project. The calls are the whole
  organization's, so one limited to some projects is refused.

How to read it: a client that opens a browser window for every action shows as
replies with several tool calls at once (`parallel`) or the same tool twice
(`repeated`); a tool that keeps failing shows in *tool errors*; a slow
provider shows in p95. Rate limits (429) and 5xx are counted apart.

### Trace tool calls (opt in)

The counts above show *that* a reply asked for several tools at once, not *what* it asked. When you need that, an admin of the organization can switch on a trace from the Diagnostics page (or `cloudagent usage --calls --trace on`). For the next 30 minutes (up to 120) CloudAgent keeps, for your own calls only, each tool call the model makes: the tool's name and its input (for example a page address or a tab id), with secrets masked and long inputs cut. It keeps no prompt, no reply text and no tool result, writes nothing to logs or metrics, shows it only to admins of the organization, turns itself off, and deletes what it kept after a day or when you press **Stop and delete what it kept**.

## Generate output files

Declare `{"type":"file_generate_20261222","name":"file_generate","max_uses":2}` in the `tools` of `POST /v1/messages`. Use a key with project write access. Send `anthropic-workspace-id` unless the key selects exactly one project. The model takes [Generate inputs](generate#inputs) inline. The caller gets a `server_tool_use` followed by a `file_generate_tool_result` with the same tool use ID.

```json
{"type":"file_generate_tool_result","tool_use_id":"srvtoolu_1","content":{"type":"file_generate_result","name":"brief.pdf","content":[{"type":"file_generate_output","file_id":"file_example"}]}}
```

Read the ID at `content.content[0].file_id` and download with `GET /v1/files/{file_id}/content` in that project. The result includes `content.usd` and usage counts `file_generate_requests`. Failure returns `file_generate_tool_result_error` in content.
