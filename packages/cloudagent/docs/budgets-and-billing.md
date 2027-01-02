# Budgets and billing

Money on this platform is a cap at three levels and a meter underneath. The
caps are yours to set and the thing to set first: an agent with a tool loop
and no ceiling can spend in an hour what a month was meant to.

## Four caps

| level | where | what it does when reached |
|---|---|---|
| **an agent, per run** | `budget: 2` in the agent's `agent.md` | the most that agent may spend in one run, across every place it has in the flow — it stops itself mid-turn at what is left, and a later turn of its own in the same run is refused before it starts. Copies of that agent running in parallel split what is left of its cap |
| **a run** | `budget: 6` in a flow's frontmatter | a checkpoint between groups: when the run reaches the budget, the next group waits for a person’s decision. An agent already in flight finishes |
| **a project, over time** | `budget: 60` in the project's `AGENTS.md`, or Settings | new runs refuse until the window turns |
| **the organization, over time** | `budget: 500` in the organization's `AGENTS.md`, or Settings | the same, for everything |
| **runs at once** | `concurrency: 3` in the organization's `AGENTS.md`, or Settings → Defaults & policies → Governance | the fourth run waits its turn in the queue — never refused, only later. Empty means the install's share (`FOLDRUN_ACCOUNT_CONCURRENCY`), or no cap. Your own number can lower that, never raise it. On CloudAgent's hosted platform, with [plan limits](#plan-limits) switched on, the plan's runs at once is the ceiling; before that a ceiling on runs driven together guards against a loop gone wrong |
| **the queue lane** | the plan's lane (`high` \| `normal` \| `low`; with [plan limits](#plan-limits) on, the plan's fast lane is `high` and every other plan's `normal`); `priority: low` in the organization's `AGENTS.md` lowers it, and `high` there counts only with a plan that gives it | when slots are short, organizations take turns, weighted by lane — high 3, normal 2, low 1: every organization's first run goes before anyone's second, a fast lane takes three turns to a slow lane's one and never all of them, an organization with runs going waits behind one with none, and a run that has waited ten minutes moves up a turn. A flow's own `priority:` orders runs within that. The cap above still holds |
| **compute at once** | the plan's cores, memory and disk. The organization, project and flow can lower these values through `compute:` ([four levels](#compute-at-four-levels)). | what all the running sandboxes may hold together. Each sandbox is also sized to fit every applicable cap. If other sandboxes hold the remaining capacity, the next agent [waits for room](#waiting-for-room). `cloudagent usage compute` shows each pool and what it holds. The hosted platform and Kubernetes enforce the shared pools. A Docker install applies CPU and memory limits to each sandbox. |
| **room to start** | the install's `FOLDRUN_RUN_MEMORY_GIB`, `FOLDRUN_RUN_DISK_GIB` and `FOLDRUN_ACCOUNT_PODS` | an agent whose sandbox would not fit, or whose organization already has its most sandboxes running, waits to start — `room: waiting to start — …` on its trail — instead of failing. The wait is not billed and has no time limit; the run page's start-up chip shows it as `room` ([waiting for room](#waiting-for-room)) |

**Unset means no limit.** No file, no key, `budget: unlimited` — all the
same: the platform invents no cap on its own. The two caps over time take
a period: `budget: 60` alone is per month, as it always was; `budget: 60/day`
and `budget: 60/week` say so. The window is measured in the organization's own
calendar (`timezone:` in `AGENTS.md`, nearest wins), so a daily cap resets
at midnight where the customer is, not at midnight UTC. The two per-run
caps take no period — an agent has no calendar, and writing one there is a
mistake the editor names rather than a cap it quietly keeps.

A cap is a literal, never an expression, so it is readable off the file.
A flow checks its budget before starting each group. Agents already running
finish their turns, so a group can take the total above the budget, including
the last group. A launch can lower the configured budget. A later approval
at a flow budget gate applies only to that run.

**What counts as spent is the whole bill**, tokens and the sandbox seconds
behind them. This matters more than it sounds: an agent's work that calls no model —
a script looping on a page that never loads, a browser waiting for a selector
that never appears — spends nothing in tokens and would once have been capped
by nothing at all, while the sandbox billed by the second. The platform sets
no clock of its own by design, so the cap is the only backstop there is, and
it counts everything.

**A model's cost in an agent's and a run's `budget:` is its list price, before
the margin**, whoever pays. It is each agent's `costUsd` in the run's
record; a model with no price in the list is estimated, and says so
(`costEstimated`). Credits are charged with the margin added, so the credits a
run takes for its model use can be more than its budget counted. The two caps
over time count what was charged, margin included.

The organization's cap and a project's are checked separately and both apply:
the project one stops that desk, the organization one stops everything.

**A cap over time warns before it refuses.** At 80% and again at 95% of a
project's `budget:`, the project's notification destination is told what
has been spent and what happens at the cap. Each mark is sent once per
window — today, this week, this month, whichever the cap is over — and
resets when the cap does. Without it the way a customer learns about the
cap is a desk failing to start on a Tuesday.

Size the run cap from the run records, at two or three times the median — real
work never trips it, a runaway is stopped where it went wrong, and the
failure notification says why. The dashboard's Usage page shows spend by
project and by meter.

### Compute at four levels

CPU, memory and disk are each capped at four levels (27 Oct 2026). Every
level only narrows the one above it; a sandbox must fit all of them.

| level | where | what it caps |
|---|---|---|
| **organization** | the plan (or the install's `FOLDRUN_ACCOUNT_*`); `compute:` in the organization's `AGENTS.md`, Settings → Defaults & policies → Governance or `cloudagent organization set compute` lowers it | everything the organization's running sandboxes hold together |
| **project** | `compute:` in the project's `AGENTS.md`, its Settings → Policies → Governance, or `cloudagent project set compute … --to <ws>` | what that project's running sandboxes hold together |
| **run** | `compute:` in the flow, the flow's card, or `cloudagent flow compute <flow> …` | what one run of the flow holds at once across the agents working side by side — each run has its own |
| **sandbox** | the agent's `compute: {vcpu, memory, disk}`; the plan's (or install's `FOLDRUN_STEP_MAX_*`) most for one sandbox — on CloudAgent's hosted platform an organization without a plan, or whose plan sets none, gets the entry plan's | one agent's sandbox |

```yaml
# AGENTS.md (the organization's or a project's), or a flow's frontmatter
compute: { vcpu: 4, memory: 8Gi, disk: 40Gi }
```

Any dimension may be omitted. Each sandbox gets the tightest applicable
value for each dimension. When other sandboxes use the remaining pool
capacity, the agent waits for room. The run trail names the pool,
for example `room: waiting to start — 3 of this run's 4 vCPU is held by its running steps…`.
`cloudagent usage compute` and `GET /v1/organization/usage/compute` show every level — the
organization, each project and each live run — with what it holds. Before
27 Oct 2026 a project's `compute:` was read nowhere; it now caps that
project.

### Waiting for room

An agent that finds no room for its sandbox — its run's, project's or
organization's pool, its organization's most sandboxes at once, or the node's memory
or disk — **waits; a wait never fails an agent**. There
is no time limit (until 27 Oct 2026 an agent failed after 30 minutes). The
runner lowers the requested compute to the sandbox's applicable ceilings
before admission. The resulting sandbox fails immediately if it exceeds
a configured admission ceiling, such as the largest node's memory
(`FOLDRUN_NODE_MAX_MEMORY_GIB`). Without that node ceiling, an oversized
sandbox may wait for Kubernetes to place it.

- **In turn.** Within an organization the oldest waiting sandbox starts first: a
  later, smaller one never takes the gap an older, bigger one is waiting
  for. Across organizations, the node's last room is kept for the oldest sandbox
  whose own organization would let it start. A sandbox's place in line is when it
  first found no room, and it keeps it.
- **In the queue, not on a worker.** After a minute of waiting
  (`FOLDRUN_ROOM_PARK_AFTER_SEC`), once nothing else of its group is
  running, the run goes back to the queue with its place and looks again
  every 20 seconds (`FOLDRUN_ROOM_RECHECK_SEC`), so waiting runs never hold
  the workers other organizations' runs need. An agent whose sibling in its group is
  still running waits beside it. A wait is not a try: it spends none of
  its `retry:`, and a stop ends it like any other.
- **Seen.** The run page says *Waiting for room to start*, why, and since
  when; Settings → Defaults & policies → Governance and `cloudagent usage compute` list every
  waiting agent, oldest first (`waiting` in `GET /v1/organization/usage/compute`).
- **Told.** After an hour (`FOLDRUN_ROOM_ALERT_MIN`) the project's
  `notify:` hears of it once, as event `room`, with what to change: ask for
  less with `compute:` or allow the organization more compute.

- **In turn, by scope.** An older sandbox goes first among the sandboxes of the
  scope that holds it back: its run's own pool among that run's, its
  project's among that project's, otherwise among all its organization's —
  so an agent stuck behind a narrow pool of its own never holds back the rest.

Nothing is charged while an agent waits — the meter starts when its sandbox
does. A sandbox the cluster has no node with room for yet — not enough cpu,
memory or disk free (it says so: *no node has room for this sandbox yet*)
— waits too, and that time is credited off the bill. So does one an
autoscaled cluster is adding a machine for (*a node is being added for
it*) or whose node pool is at its size cap (*the cluster is at its size
limit*); a sandbox placed on a machine that has just started gets its full
start-up time from the moment it is placed. One it can never place (a
claim that does not exist, no node that matches and none being added)
still fails. On a self-hosted Docker install there is no room gate, so nothing
waits.

The wait for a machine is said the moment the cluster says it (9 Dec 2026;
until then nothing was said for the first three minutes): the run page
shows *Waiting for a machine with room*, with since when, and it is gone
once the sandbox is placed. Where the cluster adds machines itself and
says so on the sandbox, it is refined to *Starting a machine for it* once
one is being added, or *Shared capacity is full* when the pool is at its
size cap; elsewhere (or where the platform may not read those words) it
stays *Waiting for a machine with room*, whatever the reason. The run
(`GET …/runs/<id>`, its stream and a waited `202`) carries it on the agent
as `placementWait: { kind, since }`, `kind` being `placement`, `machine`
or `capacity`; an agent waiting for room carries `roomWait`. A waited `202`
gives both on every agent, `null` when it is not waiting; the run and its
stream may leave either out, which means the same.

### How many runs may wait

Waiting is the rule, but not without end. An organization may have a limited
number of runs **waiting for their turn** at once — lined up and not yet
started, sent back to the queue to wait for room, or let out of an approval
or a `wait:` and waiting for a worker. A run asleep on its own `wait:` timer,
at an approval gate or waiting for an event does not count, nor does a run
that is running.

- **The limit.** On the hosted platform each plan sets its own number:
  **10 with no subscription or on Starter, 100 on Pro, 400 on Max and Ultra** ([sizes](#credits-and-the-limits-of-each-size)). Without a plan figure it is 20 for each run
  the organization may drive at once (its own `concurrency:`, or the install's),
  and never fewer than 50. The refusal below names the number and where it
  comes from. An install sets one number for every organization with
  `FOLDRUN_MAX_WAITING_RUNS` (`0`: no limit), which wins over the plan.
- **Past it, a new run is refused at once** — never lined up and dropped
  later. A person or a key gets `409` with `code: "waiting_cap"`, `limit`
  and `waiting`, and the sentence: *this organization already has 50 runs
  waiting for their turn, its limit … nothing was started*. The dashboard
  shows it where you pressed Run, and the CLI prints it. A webhook or an
  inbound email gets `503` with `Retry-After: 60`, so its sender tries
  again, and the delivery is not remembered as handled. An outside agent
  over A2A is told the agent is busy.
- **A trigger that fires into it is skipped, not delayed.** A schedule's
  fire, a watched page's change, a debounced burst, a chained or storage
  trigger: each is written on the project's **Flows → Triggers** tab as
  *too many runs waiting*, with the sentence, and the flow waits for its
  next fire. (A webhook's sender retries; nothing else does.)
- **A threshold, not a ceiling.** The limit is checked when a new run is
  admitted. Runs already admitted still come back — out of a gate, a
  `wait:`, or back for room — so the count can pass the limit for a while;
  new runs are refused until it falls below. Two starts in the same instant
  may both take the last place.
- **Seen.** Settings → Defaults & policies → Governance and `cloudagent usage compute`
  show *N of M runs waiting for their turn* (`runsWaiting` in
  `GET /v1/organization/usage/compute`).

<span id="fair-share-across-accounts"></span>

### Fair share across organizations

The platform's workers are shared, and one organization sending a thousand runs
does not make anyone else's wait (FOL-123). Four things hold it, in order:

- **Turns in the queue.** A run's place is its organization's runs already going
  plus its place among its organization's own waiting runs, so every organization's
  first run goes before anyone's second, and an organization with work running
  waits behind one with none. Within one organization it is first come, first
  served. A plan's lane weighs it — a fast lane takes more turns than a slow
  one, never all of them — and a run that has waited long gains a turn
  every ten minutes, so nothing waits for ever. The test the platform is
  held to: one organization floods 500 runs while three others keep sending
  theirs, and the others' longest wait stays where it was without the flood.
- **Runs at once** (above): an organization at its number has its next run
  stepped over, not refused; it starts when one of its own ends.
- **Compute at once** (above): an agent waits to start until its organization's
  running sandboxes leave room for it in the organization's pool. This is where a
  plan's cores, memory and disk are enforced — before a sandbox exists, so
  an agent over it waits instead of failing. It is not a Kubernetes
  `ResourceQuota`, on purpose: a quota refuses the pod at creation, which
  would fail the agent, and does not queue anything. It is also not as hard
  as one: the gate is held by each worker for its own sandboxes, so workers
  looking at the cluster in the same moment can each start one more sandbox
  than the pool allows; a cluster that cannot be listed is not treated as
  full; and nothing outside the gate stops the extra pods from running if
  the cluster has the room. Each sandbox's own limits are hard: it
  cannot use more cores, memory or disk than it holds.
- **How many may wait** (above): past it, new runs are refused with a
  reason, never dropped.

That is all the platform does on its own: it queues, it holds an agent back,
it refuses a new run with a reason. It never suspends an organization for its
load — that is a person's decision (the operator's), and the organization sees
why.

The operator watches it on the metrics scrape:
`foldrun_queue_account_pending`, `foldrun_queue_account_claimed` and
`foldrun_queue_account_oldest_pending_seconds`, each for the five busiest
organizations by rank (`rank="1"` … `"5"`) and never by name.

## Welcome credits

When the organization owner verifies their email, the organization gets **100 welcome
credits ($1)** by default. Each person gets one gift. Creating another organization,
changing your email or verifying the same address again won’t renew it. You can run
a small first flow without topping up.

Welcome credits pay for models, compute, tools, storage and network traffic.
They end **30 days after the grant**, and the credits that end soonest are
spent first. Check **Billing → Balance** or run `cloudagent billing` to see how
much of the gift is left and when it ends. The gift is already included in
your balance. If it runs out or ends and you have no other credits, top up to
start another run.

The gift doesn’t count toward the payment requirement for Established status.


## The subscription

You have one balance, in **credits**. One credit is $0.01. Credits pay for
everything: models, tools, cloud runs, compute, network and storage.

Two things add credits:

- **A subscription** adds credits every 30 days.
- **A top-up** adds credits when you buy them: $1 is 100 credits.

A subscription is optional. Billing → Plans and `cloudagent billing plans` show
each plan's price, its credits, how many of them one week may use, and what it
divides Claude's price by. Buy one with
`cloudagent billing plan starter|pro|max|ultra`. A move up starts a fresh period
from that day: you pay the new plan's full price less the credit still owed for
the unused days of the one you were on, and get a whole month of the new plan's
credits. (The dashboard and the CLI show the exact amount before you confirm.)
A move down takes effect at the next renewal, on the new plan. A plan is paid
for with topped-up money, never with welcome credits or a plan's own credits.

| | Plan credits | Top-ups |
|---|---|---|
| **Used** | first | when the plan's credits cannot pay |
| **Claude costs** | Anthropic's list price, divided by your plan's number | the standard price |
| **Everything else costs** | the standard price times your plan's rate | the standard price |
| **Weekly limit** | yes | no |
| **They end** | with the 30 days | 12 months after you buy them |

For example, on a plan that divides by 10, a Claude call with a list price of
150 credits costs 15 plan credits. With a rate of 1.8 for everything else, a
web search with a standard price of 1 credit costs 1.8 plan credits. The Rates
tab in Usage shows both prices of everything, for your plan and for top-ups.

A bigger plan gives more credits for each dollar. What a call costs in credits
is the same on every plan.

- **The weekly limit** is the most plan credits one week may use. A week is
  seven days, counted from the day your 30 days began. A renewal starts a
  fresh week.
- **At a limit, work goes on from your top-ups** at the standard price, and
  you are told once. With no top-ups it stops, and the answer says which limit
  is full and when it comes back. cloudagent and the dashboard show both.
- **Only top-ups pay for** fast mode, Message Batches, a Claude model you name
  as an Amazon Bedrock model, and calls made for an end customer.
- **Fable** is in Max and Ultra. It may use up to half of the week's credits
  and half of the period's. Past that, top-ups pay for it.
- **When Claude is busy.** Plan credits pay for Claude on shared capacity. If
  none is free, top-ups pay for the call at the standard price. With no
  top-ups you get `503 supply_busy` and can try again shortly.
- **Top-ups bought when they were sold without an end date never end.**
  `cloudagent billing` lists what ends and when.

Top-ups have no monthly limit unless you set one. A **monthly spending limit**
runs with the plan period: set it in Billing → Plans or with `cloudagent billing limit <usd>`. Clear it with
`cloudagent billing limit none` to spend up to your balance.
It limits what your top-ups may pay; the plan's own credits have the weekly
limit. The limit counts both completed charges and active holds. Each model
call paid from top-ups reserves its upper bound, even without a monthly limit.
You pay for actual usage when the call finishes.

### Renewal

A plan renews from the wallet at the end of each thirty days. When the wallet
cannot cover the price, **your saved card pays what is missing** (an
automatic top-up of exactly the shortfall, at least $0.50), and the plan
renews. Turn this off under Billing → Payment, "Pay plan renewals from this
card", or `cloudagent billing wallet set renew-from-card off`; then a short
wallet waits for you.

- **Before:** three days ahead, an organization whose wallet cannot cover the
  renewal gets an email saying what will happen (card or top-up).
- **When it cannot renew:** the plan pauses — no plan credits, though a
  wallet-only organization's pay as you go still applies — for **three days**.
  The saved card is tried once a day in them (three tries at most), and any
  top-up renews it within the hour. A card charge already on its way is never followed by another for the same renewal, and the plan waits for its answer. A plan that renews late starts its thirty
  days then, so the paused days are not paid for. After three days it ends,
  and you are told; nothing is owed.
- Billing → Plans and `cloudagent billing plans` show who pays the next renewal
  (the wallet, the card for the rest, or nobody yet) and, while paused, how
  long is left. A cancelled plan simply ends at its period's end.

### Pay as you go from the wallet


A plan is optional. Use welcome credits or top up with
`cloudagent billing top-up <usd>` to run agents, flows and cloudagent. You pay as
you go at the standard prices for models, compute and tools. A top-up has no
weekly or monthly limit, unless you set one.

- **Monthly spending limit.** Without a plan the limit resets at the start
  of each UTC calendar month. There is none until you set one: top-ups have no
  weekly or monthly limit of their own. If a plan ends, its limit carries over. Set a limit in Billing → Plans or
  with `cloudagent billing limit <usd>`. Use `cloudagent billing limit none` to
  remove the limit and spend up to the wallet balance.
- **Prepaid only.** Work is admitted only while the wallet holds enough for
  it beside everything already running; it never runs on credit. A run the
  wallet already paid for may finish on the small finishing allowance every
  run has.
- **After the gift.** A manual adjustment alone cannot start paid work.
  Refunded payments and lost disputes do not count toward the amount paid.
- New organizations with no plan work at the base limits (2 vCPU and 6 GiB at
  once, five runs at a time), until they choose a plan.

A request that needs more credits returns `402 credits_empty`. A monthly
spending limit has its own code, `extra_usage_cap`.

### Platform tools

CloudAgent's own tools are priced per use, set by the operator and listed at
`/v1/pricing` (`tools`). The prices below are charged per call on the API's
server tools (`web_search`, `web_fetch`, `web_browse`, `docs_read` on
`/v1/messages`), the same search and fetch as routes of their own
(`/v1/search`, `/v1/fetch`), the cloud browser for a laptop (`/v1/browse`)
and a library's docs (`/v1/docs`); an agent's own web or docs tool in a run is paid
as the run's compute instead. Extract is charged by what it read, wherever
it runs: `/v1/extract`, a stored file's text, `file_extract` on
`/v1/messages`, an agent's `extract_text`, a run's inputs, and the images and
PDFs a key set to `media: text` has read before its model calls (since 16 Dec
2026; it was free). Tools spend credits even when Claude calls them on
`/v1/messages`. A failed call costs nothing except for code, which is charged for its time once it starts.

| Tool | Price |
|---|---|
| web search | $0.018 a search |
| web fetch | free (the page's tokens are what it costs) |
| web browse | $0.002 a browser-minute, one minute at least |
| extract | $0.001 a page, $0.003 a page read by OCR, $0.006 a minute of audio or video, as the extraction service counted them; the same file again is free ([Files to text](extract.md#what-it-costs)) |
| docs | $0.002 a look-up that answered (`docs_read` on `/v1/messages`, `/v1/docs`); CloudAgent's own docs (`library: "foldrun"`) free |
| code | The sandbox size × seconds at the compute prices. Execution time rounds up to whole seconds for `POST /v1/code_execution` and the `code_execution` server tool. A reusable `code_execution` container also accrues idle time after each call. |

**extract** holds the most a file can cost before it is read (the pages,
those that may need OCR, its length, as the extraction service measures them)
and charges what it actually read, never more. A price the operator has not
set is not for sale: such a file is refused (`503`, `not_priced`).

**code_execution** (cloud code execution) is charged like compute, not per call.
Before it starts, the worst case (the size × the whole time limit) is held;
the charge is the seconds the command was seen to run, never more than the
time limit, and the rest of the hold is released. Credits cover the hold and
the charge. A call that never started is free. One cut off after it started is
charged the seconds it was seen to run. On the Usage page it is the
**Code sandboxes** meter: the seconds charged and their credits. The
operator's compute waiver covers it; a models waiver does not.

For [Anthropic's code execution](api-usage#server-tool-anthropics-code-execution),
each bash or file call reserves credits for its time limit plus 300 seconds.
The call pays for its execution and the idle seconds that follow it, up to
300, until the next call is sent or the container ends. That includes idle
time after the last call. Startup is free and the unused credits are released.

When a request returns `402 credits_empty`, check `balances.credits` and
`needs` in the [API error](api#errors). A positive balance can be too low
if other work has reserved credits. Top up at `top_up_url` or retry after
that work finishes. A `503 billing_unreadable` means the balance could
not be checked. Retry after the delay in `Retry-After`.

A scheduled run whose plan ended before it was dispatched is marked failed
(`not started: …`), its hold released and nothing charged.

## Credits and the limits of each size

The balance is kept in dollars. The dashboard shows it in credits with the
dollars beside it (`12,340 credits ($123.40)`); the command line shows
dollars (`$123.40`). The ledger counts **credits: one credit is one cent**, so
every statement, budget and refund reconciles to one column. Dollar amounts
are written the same way everywhere: `$1,234.56`, and `−$1.20` below zero.

Each subscription size also sets how much an organization may run at once. An
organization with no subscription has Starter's limits.

Once the platform's
operator switches [plan limits](#plan-limits) on, the plan's compute at once
and one sandbox's most are those figures instead, and so is the queue lane
(`cloudagent organization limits`); disk and projects waiting stay as below until
their own limits are built:


| size | compute at once | one sandbox, at most | projects | runs waiting | queue lane |
|---|---|---|---|---|---|
| **none / Starter** | 2 vCPU · 6 GiB · 20 GiB disk | 2 vCPU · 6 GiB · 10 GiB disk | 2 | 10 | normal |
| **Pro** | 4 vCPU · 16 GiB · 40 GiB disk | 4 vCPU · 14 GiB · 20 GiB disk | 5 | 100 | normal |
| **Max / Ultra** | 16 vCPU · 32 GiB · 160 GiB disk | 8 vCPU · 32 GiB · 40 GiB disk | unlimited | 400 | fast |

The platform's operator can raise any of these for one organization.

**Compute at once** is the combined CPU, memory and disk all the organization's
running sandboxes may hold. **One sandbox, at most** is the plan's ceiling for
each agent. For example, the default hosted sandbox is 3 vCPU and 6 GiB
before caps. Starter's per-sandbox limits lower those figures automatically.

An agent may wait for a machine to start on. It is free while it waits.

**How credits are spent.** The Usage page and `GET /v1/organization/usage` show
the credits available for cloud runs, tools, models, compute, storage and
network traffic. The credits that end soonest are spent first. On the hosted
service a top-up lasts 12 months (`billing.topup_months` in the operator
console); a self-hosted installation can set a lifetime with
`FOLDRUN_CREDIT_TTL_MONTHS`.

Your plan's credits are part of this balance and are spent before top-ups.
What is left of them ends with the period and does not carry forward. Only
topped-up money can pay for the next period.

**Seats are unlimited** on every plan: agents work, people supervise, and a
per-seat fee would tax the approver the safety story depends on.

**Bring your own model key** and tokens cost no credits at all — the model
is billed to your own provider account. Credits still pay for sandbox
time and other platform usage.
An agent's work counts as BYOK when it ran on a key of the organization's own
(Settings → Models, or a `provider:` block); the run page says which
credential each agent used. On a hosted platform every customer organization brings one
([providers](providers.md#your-organizations-own-model-key)).

**On CloudAgent's models** (hosted; [providers](providers.md#foldruns-models))
the tokens are bought from the platform instead: see
[CloudAgent's models](#foldruns-models) below.

**Going into minus.** Ordinarily an empty balance starts no run. The
platform can allow an organization to run below zero — to a floor, or with none —
for a customer on invoice terms. It shows on that organization's Balance page
and on the audit; it is a term, never a surprise.

**Charges an organization does not pay.** The platform can waive any of the three
meters for one organization: model tokens, sandbox time, network. It is set per
organization by the platform, never as an install-wide rate, because a
rate turned off globally would quietly stop charging every customer. The
meters still run and the Usage page still shows everything measured; what
changes is the bill. Every run still writes a ledger line — at zero when
everything is waived — naming which legs were waived, so a statement that
totals nothing has a reason printed on it rather than looking like a fault.
It is for the organizations the platform runs itself, and for pilots and
partners whose compute is absorbed by arrangement.

## Organization trust limits

Both brands use the same trust levels for tracked end customers and displayed retention.
Read your figures in Billing, with `cloudagent organization limits`, or from
`GET /v1/organization/limits`. The public catalogue publishes the console figures in
`trustLimits`. New is the default. Contact the operator to request more room.
Retention rows describe the level in days. The installation controls pruning.

## Plan limits

Each plan also sets how much an organization may hold.

The figures are the
platform operator's, set in the console, and every surface reads the same
ones: `cloudagent organization limits`, Billing → Plan, `GET /v1/organization/limits`,
and the public price list (`GET /v1/pricing`, each subscription's
`limits`). Until the operator switches plan limits on, nothing here is
limited and every figure reads "not set", except **shortest schedule**, which
already holds.

| limit | what counts |
|---|---|
| **organizations you own** | organizations one person owns; counted when an organization is handed to them (the largest plan among their organizations decides) |
| **members** | people in the organization, with invites still waiting counted when a new one is sent |
| **projects** | projects in the organization |
| **API keys** | live keys made on purpose (dashboard or `cloudagent keys create`, including keys with model access and A2A keys); a `cloudagent login` key is your sign-in on one computer and is never counted, and rotating a key does not count against the key limit |
| **scheduled flows** | flows with `trigger: schedule` across the organization's projects |
| **shortest schedule** | the closest two fires of one schedule may be, in minutes: 60 with no plan or on Starter, 15 on Pro and up. A file with a closer schedule is refused when you save or deploy it. One already there keeps running, at the first fire of each window, and the project's Triggers tab says so. To start work the moment something happens, use `trigger: storage` or `trigger: webhook` instead: neither has a gap |
| **publish over A2A** | whether flows may be published to outside agents |
| **runs at once** | runs of the organization that hold a slot together; one past it waits in the queue for one of the organization's own to finish, never refused |
| **cloud cloudagent sessions at once** | cloud cloudagent turns running together (a turn on a snapshot of your folder, a session's own turn, or a cloud job sent with no folder); one past it waits in the queue the same way. Each turn is also a run, so runs at once holds it too |
| **cloud browsers at once** | cloud browser calls with no run behind them (`web_browse` on `/v1/messages`, `POST /v1/browse`, cloudagent's cloud browser) running together; one past it waits for a browser inside its start allowance, and up to two more may wait in line behind them. A browser a run opens is that run's |
| **vCPU and memory at once** | what all the organization's running sandboxes (and code jobs) hold together, by the size each was given; an agent past it [waits for room](#waiting-for-room), never fails |
| **vCPU and memory in one sandbox** | the most one sandbox may hold; the runner reduces larger requests to this ceiling before admission |
| **one run, active at most** | how long one run may be active, from when a worker first picks it up; time it spends parked — waiting for an approval, a `wait:`, or room to start once it has given its place back — is not counted; an agent that waits with its sandbox open (asking you while it works) is. Past it the run is stopped as if you had stopped it: its running agents' sandboxes end, nothing after it starts, and it is settled like any stopped run. The figure is fixed when the run first starts |
| **API rate** | how many times the base rate the organization's keys and people may call the API: the base is 300 reads and 60 writes a minute for one key or person, and three times that for the whole organization; a Pro organization at 3× has 900 and 180 per key. Past it, `429` with `Retry-After`, never a refusal of the work itself. API keys → API and `cloudagent api version` show the minute's numbers |
| **storage included** | the GB of stored files the plan includes (none with no plan); what is stored past it is charged by the GB-month, as [storage](#what-a-credit-buys) says, and nothing is refused |
| **fast queue lane** | whether the organization's runs take the fast lane (`high`) when slots are short, three turns to a normal lane's two ([the queue lane](#four-caps)); nothing is refused either way |
| **end customers** | the [end customers](runs#end-customers) the organization has named on runs and gateway calls, or an admin added, and not forgotten. Every id is recorded first; for a record-only period nothing is refused, so the customers you serve are all recorded (register ones that have not called lately with `cloudagent customers add`). After it, only a **new** id past the figure is refused; one already recorded never is, whatever the count. An admin frees a place by forgetting one (`cloudagent customers forget`, API keys → Customers) |
| **run history and backups kept** | the trust level’s run history and backup window. Shown only: nothing is deleted because of the plan, and the platform keeps them as long as its own window (90 days on CloudAgent's hosted platform) |
| **audit log kept** | the trust level’s audit window. Shown only, the same way (365 days on CloudAgent's hosted platform) |
| **Fable** | A key that can spend credits can use Fable.On Max and Ultra, plan credits pay for it, up to half of each week and period. Otherwise top-ups do. |

An organization with no plan (wallet only) has the smallest figures. A plan
whose renewal is being retried (up to three days past its period) keeps its
figures until the retry ends.

When something would go past a limit it is refused with `402` and
`code: "plan_limit"`, saying the limit, the plan's figure, how many the
organization holds and the smallest plan for sale that would allow it:

```json
{ "error": { "type": "billing_error", "message": "Move up to a larger plan, or remove one you no longer use (run `cloudagent organization limits`): the Starter plan includes 5 API keys and the account has 5 — Pro includes 20: https://…",
  "code": "plan_limit",
  "planLimit": { "limit": "api_keys", "plan": "starter", "allowed": 5, "current": 5,
                 "upgrade": { "plan": "pro", "allowed": 20, "url": "https://…/dashboard/billing/plans" } } } }
```

**Moving down past a limit takes nothing away.** Everything stays readable
and keeps working: keys, members, projects. Only something new past the
limit is refused until the organization is under it. Scheduled flows past the
count are the exception that must choose: the first ones in project, then
flow, order keep firing and the rest wait (their trigger log says why);
fires closer than the shortest schedule are skipped, never made up later.
A flow published over A2A on a plan without it takes no new task; tasks
running finish and its card stays readable. Runs already going always
finish: a run keeps the active time it started with, and a run queued
before the move takes the new plan's when it starts.

**End customers are recorded before they are counted.** The record-only
period starts once CloudAgent has checked every server records them, and
lasts as long as the operator set (proposed 30 days); Billing → Plan,
`cloudagent organization limits` and the end customers row of `GET
/v1/organization/limits` (`phase`: `record-only` or `enforced`, `recordingFrom`,
`enforcedFrom`) say where it stands. Past it, a run start or gateway call
naming a new id when the organization is full is refused `402 plan_limit` with
the organization’s trust level and a way to request more room; the refusal does not say how many customers the
organization has (a key held to some projects never learns it), and
`cloudagent customers tracked` (an admin's) lists them. Moving down takes no
customer away. An `Idempotency-Key` retry after a limit increase, a forget or an
add is taken again, never answered with the old refusal.

**The "at once" limits make work wait, never fail.** Past runs, cloud
cloudagent sessions or browsers at once, nothing is refused: the new one keeps
its place in line and starts when one of the organization's own finishes (a
browser call still ends `timeout` if none frees inside its start
allowance). After a move down, everything already running finishes. A
figure the platform operator placed on one organization by hand holds it
instead of the plan's, and the organization's own `concurrency:` may lower its
runs at once, never raise them. Moving up lets runs already waiting start
within about half a minute.

## What a credit buys

If a try fails because of us, the run page says **Not charged: this try failed because of us.**
We return any model or tool charges we can trace to that try to the credits
that paid for them. The original expiry dates still apply. Other tries are
charged as usual.

Six meters, at the platform's rates. Every charge is recorded in **two
halves** — what the models cost and what the platform under them cost — and
the Usage page, the statement and its CSV all show them apart. They are
different questions: a customer on their own model key pays no model half
at all, and one whose bill moved needs to know which half moved. The halves
always sum to the charge. There is no run fee, no minimum charge per run and
no charge for how busy the CPU was: compute is the size the sandbox was
given, for as long as it held it.

| meter | what it counts |
|---|---|
| **tokens** | model usage at cost, times a margin. **Bring your own key and the margin does not apply** — an agent on your own key is billed nothing for tokens. On CloudAgent's models, each call at CloudAgent's price list, times the margin ([below](#foldruns-models)) |
| **vCPU** | per second, the cores an agent's sandbox reserves while it runs |
| **RAM** | per second, the GiB an agent's sandbox reserves while it runs |
| **sandbox disk** | per second, the GiB of disk the agent may write; deleted when its sandbox ends |
| **storage** | per GB-month, the files you keep between runs **over your plan's allowance**, accrued daily. Only the GB above what your plan includes are charged (the subscription: what `/v1/pricing` lists for your size — Starter 2 GB, Pro 5, Max 25, and with [plan limits](#plan-limits) on, none with no plan; the old platform plans: Free 2 GB, Starter 10, Pro 100, Scale 1 TB). It counts your projects' files and your run history, as they are now; a GB is 2^30 bytes |
| **traffic in** | per GB (10^9 bytes) a sandbox receives from the internet, at its own price. Model calls and platform tools are never traffic. Not charged until a price is set |
| **traffic out** | per GB (10^9 bytes) a sandbox sends to the internet, at its own price. Model calls and platform tools are never traffic. Not charged until a price is set |
| **search and browser pods** | an organization's search engine and its browser run as pods of their own. Each is charged like an agent's sandbox: the vCPU and GiB it holds, for the seconds it lives (idle time included, until it is let go), at the same vCPU and RAM rates; the traffic it moves is not charged. A search pod holds 0.25 vCPU and 0.75 GiB and a browser pod 1 vCPU, 3 GiB and 4 GiB of disk by default; the platform's operator sets these sizes, so the size shown is the one in force. Each pod's requests equal its limits, so you are charged for exactly what is reserved for it, at the size the pod was made with. |
| **warm builds** | when you deploy, your project's environments (the packages an agent declares) are built ahead of its first run, in a short pod. **You pay for it**, because it is the work the first agent would otherwise have done in its own sandbox: a small sandbox's vCPU and RAM, with the largest disk configured among agents that use the environment, or the small sandbox preset if larger, capped by the organization pool and per-sandbox disk ceiling, for the seconds it ran from when it was placed on a machine; what it downloads is not charged. Waiting for room is not charged. It is bounded (one build at a time, ten minutes at most) and shown as its own line, so it is never hidden in another |

The rates are on the Usage page's **Rates** tab, in `cloudagent usage rates`,
in `GET /v1/organization/usage/rates` and, for anyone, in the public
`GET /v1/pricing`. They are the rates charging uses, read when you look.
In **Usage → Rates**, look for the **Fast** row for a model's fast price.
**Usage → Tokens** labels fast calls **Fast**. Open **Usage → Batches** to
track [Message Batches](api-usage.md#message-batches).

A default sandbox (2 vCPU, 2 GiB) costs about 19 credits an hour (8.5 a vCPU-hour, 1.1 a GiB-hour: priced on the worst case, a half-used on-demand machine, plus 20%). The Usage
page's **Compute** tab shows each meter with its quantity, rate and credits,
the plan fee as its own line, and what each sandbox size costs per hour;
`cloudagent usage meters` prints the same.Its rates are the standard ones, which top-ups pay; where your plan credits pay a multiple of them, a line says so.
A model or tool call is counted when it ends. The search pods, browser pods and
warm builds each have a line with their pod-hours, sessions and the GB they
received and sent; storage shows the GB held now against what your plan includes.

There is deliberately **no fee per agent or per run**. An agent's work is
billed in sandbox-seconds, so a fee on top would charge compute twice and
punish a well-factored flow for calling more, smaller agents. The Usage page shows every table in credits at
today's rates beside the meters, so a customer can read what a run will
cost from what the last one consumed.

### CloudAgent's models

An organization on [CloudAgent's models](providers.md#foldruns-models) pays for each
model call at **CloudAgent's price list** — per million input, output,
cache-read and cache-write tokens, per model — times the margin in force.
Settings → Models shows the list as you pay it, and so does
`cloudagent organization model prices`. A model not on it is refused. Every Claude
model Anthropic serves to all customers is on it, older versions included
(Fable, Opus, Sonnet and Haiku), at Anthropic's list prices; a dated
snapshot id (`claude-haiku-4-5-20251001`) is priced as its alias.

- **Metered per call**, by the platform's model gateway, from the usage the
  provider reports — not from what an agent says it spent. A call the
  provider refused, or that got no reply at all (the caller left while it
  waited, the connection failed), costs nothing. An Anthropic-format
  stream cut off before its last word on usage is charged what it used so
  far: the input and cache the provider reported at the start, and the
  output — the provider's own count if it sent one, else what was streamed
  at three bytes a token, that guess never past the call's output limit. A
  stream cut before it started costs nothing; one whose start reported no
  input, or a reply in another format cut off before its usage, is charged
  at the call's estimate.
- **What a key shows as spent** (the status line, `GET /v1/usage`,
  the API keys page, `cloudagent keys ls`) counts calls that have ended. A
  call still running holds an amount against the key's limits; it appears
  in spend once its charge is final, so a call ending never makes the
  number fall.
- **Charged within minutes**, as its own line on the statement — "CloudAgent's
  models: N calls (provider model, …)" — one per run, or per eval grade,
  draft or assistant conversation. The run's own charge (sandbox time,
  network) is a separate line, as before.
- **No daily limit.** There is no cap on what an organization spends on
  CloudAgent's models in a day, unless support set one for it. A
  [budget](#four-caps) of your own can limit a day, a week or a month.
- **The wallet pays for it.** A call starts only while the organization's
  available credits cover the hold.Plan credits are spent before top-ups.
- **A step that has started finishes.** At zero, the running step may go a
  little past it and no new step starts
  ([when credits run out](#when-credits-run-out-during-a-run)). A new run, or
  a call outside a run, is refused at zero.
- **Your own key costs no credits.** The Usage page's Tokens tab lists those
  calls at 0 credits so you can still see what was used.

### Models paid from credits

OpenAI and Amazon Bedrock calls are paid from credits, including the welcome gift. The available credits must
cover the call's upper bound, including the requested output. A smaller
`max_tokens` can reduce the amount held. You pay for actual usage.
If the balance cannot cover the hold, the call returns `402 credits_empty`.
The monthly spending limit still applies. If the key’s wallet budget is zero,
change its budget on the API keys page before retrying.

## Prompt caching

Every agent's model calls are cached by prefix, on the provider's side: a
request whose opening bytes match one the model has seen reads the model's
work on them instead of paying for it again. The opening is the agent's
tools and system prompt, then the conversation so far. Each turn of an agent
re-reads what the turn before sent, and the same agent's other places in the
flow share the same opening. Nothing has to be switched on.

A read from the cache is priced at a tenth of fresh input, and a write at a
quarter more; an agent's cost uses those rates, both against its `budget:` and
on the ledger. The record keeps the counts apart (`tokens.cacheRead`,
`tokens.cacheWrite`, see [Runs](runs#the-record)), and the run page, the
Usage and Observe pages, `cloudagent report`, `cloudagent usage` and
`cloudagent observe` show the **cache hit rate**: cache reads over all input,
counted over the agents that report the split (from 18 Oct 2026).

### How the prompt is laid out for it

A byte that differs invalidates everything after it, so the system prompt
is assembled in **layers**, the ones that never change first (from 20 Oct
2026): the agent's prose, its locale and place, `AGENTS.md`, skills,
knowledge, APIs, tools, secrets and the platform's rules; then
what moves between runs — the memory index, the state files and the clock.
The prompt is built once each time an agent starts and cached as one block,
so every turn re-reads it, and so does the same agent's next turn in the
same run while it is unchanged. When an agent's memory or state changes, its
next start writes the prompt again; across runs a day apart that costs nothing
extra, since the cache has expired by then anyway. Each layer's name,
length and hash ride on the agent's record in the run as `promptLayers`.

A **fan-out** of one agent (`each:`) starts one instance first and holds
the rest until its first response has begun, then starts them together:
the cache entry a request writes is readable only once its response has
begun, and twenty copies started at once would each write the same prefix
and none read it. It waits for the response, not for a fixed time — each
copy spends seconds starting its sandbox before it calls the model, and a
timer would release the rest before there was anything to read. The
waiting copies say so on their trace (`prompt cache: waiting for the first
… step's reply`); `parallel:` still caps how many run at once after that.
On dev, 20 Oct 2026, the waiting copies of a three-way fan-out read 88% of
their input from the cache, against 19% for the one that went first.

### When an agent wrote instead of read

An agent that wrote a fifth or more of its input to the cache gets a
**prompt cache** line on the run page and in `cloudagent report`, saying why:
`memory, clock changed since step 2` compares its layers with the same
agent's previous turn in the run; `the agent's first step in this run` is
the write every run pays once; `the same prompt as step 2; the entry had
expired or was still being written` means nothing in the prompt moved —
the gap was longer than the cache lives, or two copies raced.

The cache keeps a prefix for five minutes after its last use, on every
key and every call: cloudagent, Claude Code, the API and agents on the platform
alike. An hour asked for by the caller (Claude Code and Claude Desktop ask
for it) is sent as five minutes. A write is charged at the five-minute
price. A low rate usually means one of:

- the agent's prose changes from run to run — keep per-item data in the
  flow line's instruction, not in `agent.md` or `AGENTS.md`;
- re-reads further apart than the cache lives — a `wait:` or a slow
  fan-out on an API key;
- a short agent with few turns, where there is little to re-read.

Providers on the OpenAI format (`provider:` with `format: openai` or
`responses`) cache on their own side; the share they report comes back as
`cacheRead` too. Where the endpoint routes its cache by a key (OpenAI,
Mistral), every request of an agent carries the same `prompt_cache_key`,
one per agent and organization, so its requests land where its prefix is. Other
endpoints get the layered prompt and nothing else; a self-hosted model
(vLLM, Ollama) caches prefixes in its own memory and benefits the same way.

## What each desk costs

The Usage page's per-project tables are rolled up from the run records,
which is right for counts of agents and pod seconds and wrong for money over
time: run records are pruned, so a desk's cost history disappears exactly
when it becomes interesting, and a record holds what a run consumed rather
than what it was charged.

So every charge also carries the flow it was, and that charge split across
the agents that did the work — in proportion to what each agent actually
consumed, normalised so the shares add up to the charge. The fixed parts of
a bill are spread the same way, which is the ordinary treatment and the only
one where a column of shares equals the invoice.

The Usage page shows both, by week, with the change between the last two
**complete** periods so a partial week never reads as a collapse. Charges
written before attribution existed appear as a remainder rather than being
quietly dropped: a breakdown that does not add up is worse than one that
admits what it cannot place. `GET /v1/organization/usage/history?days=` is the same
thing as JSON.

Inside one run, each agent has its own money too (4 Dec 2026): on the run's
page, in `cloudagent report <run-id>`, and as `estimatedUsd` and `chargedUsd` on
each entry of `steps` (one per agent) in `GET /v1/projects/<ws>/runs/<id>`. An agent's estimate is its own
calls to CloudAgent's models and tools (including the attempt still going,
excluding tries marked **Not charged**) plus its share of the run's compute; once the
run is settled, its charge is its calls' share of each "CloudAgent's models"
line (a waived line adds nothing) and its
share of the run's own line. So "where did this run's money go" — the
fixer's fourth try, the checkers it started — is read off the agents, not
guessed from token counts.

## The Billing section

Money is one subject, and the dashboard treats it as one section under the
avatar, with eight tabs:

| tab | what it is |
|---|---|
| **Balance** | the number, large, with how long it lasts in words, thirty days of spend as a sparkline, what is held against runs in flight, and Add credit with the amount that covers a month already chosen |
| **Plan** | the subscription you are on, its credits, this week's limit and when each resets, and the sizes you could move to |
| **Usage** | what was consumed, from the run records, and what each flow and agent cost by week from the ledger |
| **Statement** | the ledger as a statement: grouped by day, human labels, the balance after each line, month-to-date, filters, and a CSV for the month |
| **Invoices** | a tax invoice for every card payment — each top-up, and the old platform plans' fees — hosted by Stripe, and a statement for every month; `cloudagent billing invoices` lists the invoices and receipts in a terminal |
| **Payment** | the saved card and the auto top-up rule, with defaults derived from the burn |
| **Details** | who the invoices are made out to: legal name, ABN (or an Iranian buyer's national ID and economic code), address and the invoice email |
| **Spend limits** | the organization's cap and each project's — over a day, a week or a month — as bars with the warning marks drawn where they fire, editable in place; `cloudagent usage budget` shows the same standing in a terminal |

The balance also sits in the header of every page, tinted by runway, and a
banner appears across the dashboard when the balance is under a week's cover
or empty, carrying the one button that fixes it. A refused run says why at
the button that was clicked, with a link to add credit when money was the
reason. The old `/dashboard/wallet` address redirects here.

Adding credit is the owner's to do. Anyone else sees why the button is not
there, and who to ask, rather than a button that fails.

**Tax invoices.** Every payment is invoiced to the organization's one Stripe
customer, made on the first payment and carrying what Details holds — the
legal name, the invoice email, the address, and the ABN as the customer's
tax id (checked against the ABN rule before it is kept). A top-up's
checkout asks Stripe for a numbered invoice, not just a receipt, so a
business can claim the GST on credits. With
`STRIPE_TAX=1` (Stripe Tax enabled on the Stripe account), checkout works
the tax out from the address, collects the address and a tax id if they
are missing, and writes them back to the customer. Saving Details updates
the customer at Stripe at once; without Stripe, or when Stripe refuses,
they are kept and sent with the next save or payment.

**Manage in Stripe.** The Payment, Invoices and Details tabs carry a
button into Stripe's Billing Portal — the card and every invoice as a PDF —
for the owner. Its look is set once in Stripe's own Dashboard, under
Settings → Billing → Customer portal. The subscription itself is paid from
the balance, not billed by Stripe.

**Your data, and leaving.** Settings → Advanced → Take a copy gives the owner one JSON
file with the organization's projects, members, an index of every run and the
whole ledger (`GET /v1/organization/export`). The same place holds **Close
organization**: type the organization's name and it is suspended at once — no new
runs, schedules stop firing, its model-enabled keys are refused at the gateway and the agents
already running can no longer call a model, a tool or the network — while the platform operator settles the last
invoice and any refund. Nothing is deleted by the request itself; people can
still sign in and take the copy.

## The wallet

Usage is settled from a credit balance. Add credit by card, once or with
auto top-up; set a low-balance email so the empty wallet is never a
surprise. With billing on, an empty balance refuses *new* runs. Every run is
charged exactly once; the ledger is a database table with that as a
constraint, not a promise.

### When credits run out during a run

- **The step that is running finishes**, with its retries. Its model and tool
  calls may take the balance up to $5 below zero. That amount is one for the
  whole organization, shared by every step running at that moment. The
  sandbox time of the step is charged on top.
- **No new step starts.** The run ends as failed, and the next step says that
  the credits ran out. The results of the finished steps are kept.
- **To go on,** top up, then run it again from that step. The top-up pays what
  is below zero first.
- **Only for an organization that has paid.** With free credits alone, calls
  stop at zero.

The platform operator sets the amount: `billing.finish_step_usd`.

### Paying in Toman (cloudagent.ir)

People who pay with an Iranian (Shetab) card top up at
[cloudagent.ir](https://cloudagent.ir) in Toman, through Zarinpal. It is the same
wallet: the payment adds dollars of credit to the organization, exactly like a
card top-up here — it does not buy a plan. Billing → Balance (and
`cloudagent billing wallet`) links to cloudagent.ir's charge page with the
organization filled in, wherever cloudagent.ir is selling.

1. On cloudagent.ir the customer types the organization's sign-in email (any
   member's) or its organization id, and an amount in dollars. The
   least and the most are the same as in the dashboard, and one payment is never
   more than the gateway takes (100,000,000 Toman).
   cloudagent.ir shows the organization masked (`o•••r@a•••e.co · ac••`) and the
   price in Toman at today's rate.
2. Confirming opens an order here with that Toman figure locked for 30
   minutes, and sends the customer to Zarinpal to pay it.
3. When Zarinpal has verified the payment, the order's dollars land as a
   top-up (`zarinpal:<receipt> order:<id>` on the statement) — once,
   however many times the confirmation arrives. A payment that clears after
   the 30 minutes, or after the customer pressed back, is still credited —
   within a day of the order; later than that the platform operator credits it
   by hand (Zarinpal returns a payment nobody verified within 72 hours).

No organization yet? When the address typed has no CloudAgent organization, cloudagent.ir
offers to make one: CloudAgent (not cloudagent.ir) mails that address a sign-up
link. Opening it shows CloudAgent's own sign-up page with the address filled in
— choose an organization name and a password — and the organization starts with the
address already confirmed. It works even while sign-up is otherwise closed,
for that one address, for seven days. Then CloudAgent sends the person back to
cloudagent.ir's charge page with the address filled in, to pay. cloudagent.ir never
sees the password or a session: signing in, API keys and everything else
happen here.

The credit is bought credit like any other: it expires 12 months after
purchase if unused. The platform operator sets, in the console's Settings
under Billing:

| Setting | |
|---|---|
| `billing.ir_toman_per_usd` | Toman per dollar of credit — the market rate plus the gateway's fee and any margin. Empty: cloudagent.ir does not sell |
| `billing.ir_rate_max_age_hours` | hours before a saved rate goes stale and sales stop (default 48; 0 never) |
| `billing.ir_daily_usd` | most cloudagent.ir may open orders for in 24 hours, open, paid and failed together (default 1000; 0 no ceiling) |
| `billing.ir_site_url` | cloudagent.ir's address, for the Billing page link |

cloudagent.ir signs every call with `FOLDRUN_PARTNER_IR_SECRET` (32 characters
or more, in the platform's secret store and cloudagent.ir's own). It can only
open orders and report them paid; it never names an amount to credit. The
routes are in [api.md](api#billing).

## How the money is kept straight

The bookkeeping rules behind the numbers, for whoever has to answer "why is
my balance this".

A paid top-up generates an email receipt with the amount paid, credits added,
reference and wallet link. When no subscription or top-up credits are available
and new work is refused, the billing contact gets one email until credits return.
That notice replaces the low-balance warning in the same check. Where available,
text messages, on CloudAgent, can accompany receipts in Toman, low credit,
expiry and renewal notices, and the notice that work has stopped.

**The low-balance guard runs every hour**, and right after a run whose
charge takes the balance across the warning line. Per crossing of the line
it makes at most **one** auto top-up attempt and sends at most **one**
email; a declined card is not retried every hour — the email goes instead —
and both re-arm once the balance is back above the line.

**Tax.** A top-up credits the price before tax: with Stripe Tax on, the
Checkout price is tax-inclusive, so a $50 top-up costs $50 and credits $50.
An auto top-up is a bare charge with no Stripe Tax and no tax invoice.

**Refunds.** A refunded top-up takes off the credits it added — the charge's
own amount caps it, scaled to the pre-tax share when the charge carried tax — and the balance is **not** floored at zero: credit
refunded after it was spent leaves the organization in the red, and admission
refuses the next run until it is topped up. A refund of any other charge
(an old platform plan's fee) does not touch the wallet.

**Chargebacks.** The disputed amount comes off when the dispute opens (the
card network already has the money). The organization is found through the
disputed charge — its metadata, its payment's, then the saved customer. Won
(or an inquiry closed without a chargeback): the same amount goes back on,
once. Lost: it stays off. As with refunds, a dispute on any other charge
does not touch the wallet; it is logged and left to the platform's operator.

**Every line says why it exists.** Each ledger line carries a reason —
usage, pod, fee, checkout, auto-topup, manual, operator, refund, dispute,
dispute-won, plan, trial, welcome, grant-expired, credits-expired — and lines written
before the field have theirs derived from their key and note. Statements
label lines by it. **Burn**, the 30-day spend and month-to-date count usage
and the daily fees only — not expiries, refunds, chargebacks or an
operator's debit.

**Stripe.** Every call pins its API version (`2025-03-31.basil`;
`STRIPE_API_VERSION` overrides) — create the webhook endpoint on the same
version — and charges in `FOLDRUN_CURRENCY` (default `usd`), which is also
the unit of every balance. Set the currency before any money is on the
books; Stripe will not mix currencies on one customer. The webhook endpoint
is `<public url>/v1/billing/stripe`, sending exactly:

| event | what it does |
|---|---|
| `checkout.session.completed` | a top-up credited, or a card saved |
| `payment_intent.succeeded` | an auto top-up credited |
| `payment_intent.payment_failed` | an auto top-up refused; the warning goes |
| `charge.refunded` | a refunded top-up's credits come off |
| `charge.dispute.created` | a chargeback's amount comes off |
| `charge.dispute.closed` | won: it goes back on; lost: it stays off |

Every delivery is logged — the event, the organization, what was done or the
error, and a hash of the payload. Since 28 Oct 2026 the event itself is
kept too, for the types above only, up to 256 KB, set when it first
arrives and emptied after **180 days**: Stripe keeps events for 30, and a
replay after that needs a copy. It carries what Stripe sends (names,
emails, addresses, a card's last four digits — never a full card number),
so it is never shown to the organization. The platform can replay an event
through the same handler — Stripe's copy while Stripe has it, the kept
copy after; every write it makes is keyed once, so a replay of an event
that was handled changes nothing.

## Plan gates

Two more limits come with the subscription size rather than the wallet: how many
projects an organization may create (beyond it, creation refuses with `402`;
with plan limits switched on, the [plan's project count](#plan-limits)),
and how many runs may execute in parallel (beyond it, runs **wait** — they
are never refused, because a queued run is work that will happen and a
refused one is work that will not).

## On your machine

None of this meters. `budget:` still caps a run and every agent's cost is on
its record — the model bill is yours, paid to your provider directly.
