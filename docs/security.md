# Security

The platform runs code it did not write, on behalf of people who may be
wrong about what it will do, next to other people's data. Everything in its
design follows from taking that seriously. This page is what an agent can
and cannot do, and why.

## Where an agent runs

Every agent in a run works in its own sandbox, created for it and destroyed after
it: a hardened container on a single box, a **gVisor** pod on a cluster.
The sandbox holds a copy of the agent's folder and nothing else — not the
platform's filesystem, not the vault, not another project. When the agent's
work ends, its files copy back through a filter, and the sandbox is gone.

Startup is under a second warm, so this is not the latency it sounds like;
it is the boundary that lets one organization's agent and another's share a
machine.

What a sandbox keeps from one agent's work to the next is the organization's
runtime cache: the environments its `runtime:` declares, built once and
reused. Agents write it, so nothing in it is trusted by the part of a
sandbox's start-up that runs as root. That part never holds the agent's
environment: secrets are exported
under the names their author chose, and one called `LD_PRELOAD` or `PATH`
pointing into the cache would otherwise steer what root runs. The agent's
variables are read by the agent user's own shell, after the drop; root gets
only the proxy's, to install `runtime: system:` packages before that drop,
and touches the cache only as the agent user. The package
snapshots it restores carry a seal made with a key per organization that no agent
ever holds; a snapshot that does not match its seal is not restored, and even
a sealed one can only write package files where packages go
([system packages](agents#where-it-runs)).

## What the network allows

A run pod may reach DNS, the egress proxy where its credentials are filled
in, and — for an agent whose [network](network) is `open` — the public
internet and its own organization's search and browser pods; nothing else. An
agent that is `trusted` or `none` (the default for one that does not read
the web) reaches the internet only through the egress proxy, which holds
its list of sites per connection; where it is enforced
(`network_enforce: true` in the organization's or project's `AGENTS.md`, or
`FOLDRUN_NETWORK_ENFORCE=1` on the install) its pod has no other route, and no way to the
organization's browser or search pods. An agent that browses is held the same way where the
install sets `FOLDRUN_BROWSE_ENFORCE=1`: its browser runs inside that walled pod
([Browsing](network#browsing)); elsewhere a browsing agent is not held to its list.
(The [browse service](network#the-browse-service), where an install runs it, sends
such an agent's eligible browse calls through the proxy from a pod outside the sandbox —
the browser only: the agent's other programs, and the calls the service does not
serve, still reach sites directly.) The policy denies every private range (RFC1918) and the
cloud metadata endpoint — the address that, on a cloud host, hands out the
machine's own credentials. It cannot reach the platform's API, its
database, its object store, or another organization's pods. Project files
come and go through presigned URLs, so no bucket credential is ever in a
pod. A [test run](runs#test-runs) is denied the internet and the browser
pod as well, at the network, so an outward call from a script fails closed
whatever the script does.

The CNI that enforces this is Cilium. Two things follow
from that for anyone writing a rule: a pod is matched by its identity —
its labels — never by an address range, so an `ipBlock` on the pod CIDR
admits nothing and every in-cluster rule is a selector; and a deny beats
every allow, which is how a test run keeps every ordinary allow and loses
the internet. Hubble records every flow and every drop, which is where a
"why can't this agent reach X" question is answered.

What a run reaches on the internet, it reaches as itself. A tool that calls
a third party does so with the secret the agent was granted, and nothing
about the platform.

## What the file tools allow

An agent's built-in Read, Write, Edit, Glob and Grep are confined to its
project: its own folder, the project's shared directories, and the
organization library read-only. A path outside — an invented `/tmp/…`, an
absolute path, a directory a tool cloned outside the project — is refused
with a message naming the path the agent probably meant. Three more things
stay off limits inside the project: the secrets file, the run journal,
and the generated index of a knowledge bundle.

Refusals are counted per agent and shown on the run page. Each one is a
wasted turn; a prompt that names the exact path brings the count to zero.

**A run does not change its own configuration or code.** What an agent
writes to `AGENTS.md`, `agents/`, `flows/`, `tools/`, `hooks/`, `skills/`,
`evals/` or a retired `scripts/` directory is not kept: the project keeps its own copy, and
the run page lists each such path under "Not kept". A prompt injection
cannot widen what later runs may do. Data comes back as before — `state/`,
`storage/`, `memory/`, `knowledge/`. The one exception is an agent a person
approved before it ran (`!` or `approve: true`): the person read what it
would do, so its changes to configuration and code are kept, and listed
on the trail as "kept with approval". That is how an approved fix lands.

## Secrets

An agent names a secret in `secrets:`; the model never sees the value — it
sees that a tool exists and calls it. Secrets are never written into a
project, never in git, and reads of the vault return names, not values.

On a cluster the value does not enter the sandbox either. The worker keeps
it and the agent sends its API and model requests through an
**egress proxy** of its own for that run with `${NAME}` placeholders; the proxy fills each one for
the host it was granted to and forwards. A compromised script in the pod
reads its environment and finds the name, not the key. The exception is an
agent whose script tools or Bash need the value in process (a browser seeding
cookies), which materialises its secrets into the sandbox and says so in the
trace — unless the secret is [bound to sites](secrets#bound-to-sites): a bound
secret never enters a sandbox, because the proxy fills it for those sites
whatever program sent the request.

At rest, each organization has its own encryption key; the organization keys are
wrapped by one root key the platform holds. A stolen copy of an organization's
secrets opens nothing without it.

The egress proxy can run without that root key
([`FOLDRUN_EGRESS_MINIMAL_BOOT`](environment)). It is then given only what it
uses, each derived from the root key for that one purpose: the public half
of the key the worker signs every agent's lease with, the key of the
certificate authority it signs bound sites with, and the key that seals the
identity signing keys. A lease is sealed under the agent's own token for that
run, which the lease store never holds, so the proxy opens an agent's
credentials only when that agent presents its token — and a lease nobody but the worker could
have signed is refused.

Backups are encrypted before they leave the server. The nightly archive —
every project, run record and the database — and the server's key file
are encrypted with age to a public key whose private half is not on the
server, so a copy of the backup bucket opens nothing; the job refuses to run
rather than ship anything unencrypted. See [Backups and restore](backups-and-restore).

Wherever an agent's child processes run on the host itself rather than in a sandbox
— a script tool, a `verify:` shell, the model's own Bash tool on a laptop
or the host executor, a tool test in the dashboard — they start from an
allowlisted environment, never the platform's own: `PATH`, `HOME`, the
locale, the clock, proxy settings, `NODE_*`, the run's `FOLDRUN_RUN_*`
identifiers, and the secrets the agent declared, by name. The root key,
the datastore and mail credentials are not in it. A run container needs
none of this: its environment is the boundary, assembled from the same
rule before it starts.

A run's record is scrubbed the same way its events are: a secret quoted in
an agent's reply, its conclusion or an `output: json` value is written as
`[redacted:NAME]`. Every hook and approval token derives from the vault's
own key, created the first time anything asks — never from a constant.

## Capability is structural

An agent can do only what its file grants: the tools it names, the
secrets it names, the colleagues it may consult. An agent with no tool that
writes cannot write, whatever it is told or tricked into. This is the
platform's answer to prompt injection: not a paragraph asking the model to
be careful, but a file in which the dangerous thing is absent.

The pattern that follows from it, and that the reference desks use: the
tool that *proposes* a change and the tool that *applies* it are two tools,
and only the agent after a human gate holds the second.

### Flows published to outside agents

A flow published over [A2A](a2a) answers whoever holds a key for it, so its
**answer is a way out** as much as a network is. Two rules hold on the
platform, by every door into the files (since 5 Nov 2026):

- **Secret and code.** An agent of a published flow that holds a secret in
  its sandbox and can run code could be asked to print the secret into its
  answer. Such a flow is not published, and takes no new task, until an
  admin names the agent in `a2a: accept_risk` — recorded in the flow's
  history and the audit log ([accept_risk](a2a#secret-and-code-accept_risk)).
- **Only an admin widens it.** Publishing is an admin's approval of what the
  flow's agents can reach. An editor's change that gives one of them a new
  tool, secret, API, network, sub-agent or place in the flow, or takes a hook away, is
  refused; an admin's is audited
  ([details](a2a#an-editor-cannot-widen-a-published-flow)).

## Gates and the record

A `!` on an agent's flow line parks the run for a person, and the run cannot proceed
without a decision that is recorded — by whom, through which door, with
what note. An emailed approve link decides **one gate, once**: its token
is bound to that agent's place in that run, expires (the flow's `approve_within:`, else a week),
and — when the mail went to a named approver — decides as that person, so
a forwarded link cannot walk past `approvers:`. Only a digest of a used
token is kept, and a key rotation kills every old link. Share links are 24 random
bytes; every failed fetch is the same 404.

Every write to a project is a revision with an author; every sign-in, key
use and role change is in the audit log; every agent's tool calls, script
runs and refusals are in the run's events. A run can be reconstructed from
its record.

## What our telemetry carries

Your run's record — its prompts, replies, files, tool arguments and errors —
is yours, in your project, and goes where you send it (`telemetry:` to your
own OpenTelemetry collector, `notify:` to your webhook). The platform's own
logs and metrics are a different thing: they go to our own operations store
(in a bucket only it can read; the platform operator reads it to see what happened
to an organization — a refused sign-in, a refused key or call, a failure), and they
never carry your content.

| Carries | Never carries |
|---|---|
| ids: organization, member, API key (its id, never the key), request, run, job, task, lease, pod | prompts, replies, an agent's output |
| the names of your projects, flows, agents and evals | file names or contents, knowledge, memory |
| counts, durations, bytes, dollars, HTTP status | tool or script arguments and results |
| an error's class (`timeout`, `oom`, `disk_full`, `model_error`, `network_error`, `policy_denied`, `user_code_error`, `not_found`, `cancelled`, `platform_error`), its type, its errno or SQLSTATE, and where in **our** code it happened | an error's message or stack text, a model process's stderr, a query or its values |
| a reason word from a fixed set (`paused`, `key_revoked`, `bad_credentials`) | URLs, email addresses, anything with a space in it |

It holds by construction, not by care:

- **One writer.** Every platform log line is built from a closed list of
  fields, each with a shape: a number, a short word, or an id with no space,
  quote, slash, colon or `@`. A value that does not fit is dropped, not
  shortened. An error gives its class and code, never its words.
- **One boundary.** Every hosted process (web, worker, egress, assistant)
  replaces its console and its stdout/stderr at start. Anything else that
  prints — our older code, a dependency, Next.js — becomes "a line was
  printed here", never what it said.
- **A second line at the collector.** The log shipper keeps a line only if
  it is such a line, and of it only those fields, each in its shape — a value
  that does not fit is deleted, not stored. It never reads the namespace where
  agents run.
- **Tests.** A process inside the boundary tries every way to print a
  marker (an error's message, stack, name and code; a forged envelope; a
  raw write; an uncaught rejection) and the test reads the raw bytes; the
  source of core, platform and web is scanned for any log call that prints
  more than a literal; and metrics may only have fixed names and labels.

Each run also has one **wide event** in the platform's database (5 Nov
2026): when it was submitted, queued, picked up, when its first sandbox's
pod was ready, its tools were built and the model first answered, when it
finished; its runner image, size and model; what it held and used; its cost
and its error class. The figures the run record already has, and nothing
from its content — no prompt, reply, file or error text. It is what our run
SLOs (success rate, queue wait, pod-ready-to-first-output) are computed
from, and it goes with the run history (`runs.retention_days`) and with the
organization. Its trace — the same funnel, one span per stage — goes to our
collector under the same rule as a log line: fixed span names, the fields
above in their shapes, an error as its class; the collector drops any span
that is not exactly that. It is not your `telemetry:` export, which sends
your run's own trace to your collector.

The incident this answers: a judge's model process crashed, and the full
text of its error — which carried prompt text — went to the server log.
Today that line is `model.process_failed` with `errorClass: model_error`.

A self-hosted install writes the same lines to its own logs;
`FOLDRUN_LOG_MODE=raw` on a process puts it outside the boundary, for
debugging on your own machine. On a laptop (`foldrun run`, `next dev`) there
is no boundary: the reader is the person whose content it is, and errors
print in full.

## What we keep, and for how long

Two kinds of record, kept for different lengths of time (5 Nov 2026). The
install's operator sets both. These are what foldrun's hosted platform uses;
an install that sets neither keeps everything, as before 5 Nov 2026.

| What | Holds | Kept | Deleted by |
|---|---|---|---|
| **Run records** — your content | a run's prompts, replies, tool input and output, errors, captured calls, archived outputs | **90 days** after the run finished on the hosted platform (`runs.retention_days`; unset: kept) | the daily pass; or you, sooner — one run, a selection, or everything before a date ([how](runs#how-long-a-run-is-kept)) |
| Your files | `storage/`, `knowledge/`, `memory/`, `state/`, your agents and flows | until you delete them | you (`foldrun storage rm`, a deploy that drops a file) |
| **Audit log** — security evidence | sign-ins and refusals, keys, roles, invites, secrets set or deleted (by name, never a value), deploys, exports, support access, the operator's own actions | **365 days** on the hosted platform (`audit.retention_days`; unset: kept) | the daily pass |
| The ledger | what each run and pod session was charged | for good — a financial record | never |
| A run's wide event | its funnel's timestamps, image, size, model, figures, cost and error class — metadata, never content | with run records (`runs.retention_days`) | the daily pass; closing the organization |
| The platform's own logs and metrics | ids, counts, classes — never your content ([above](#what-our-telemetry-carries)) | 30 days | the operations store |

Every period counts from when the record was written (a run: when it
finished), and the daily pass deletes on its first round after the day. A
run whose charge has not yet been recorded is kept until it is. `0` keeps a
record for ever. An install without a database keeps its audit log in a
file, numbered by line, and does not prune it.

Closing the organization (Settings → Advanced → Close this organization) suspends it at once and tells the
platform operator, who settle the last invoice and delete the organization's data:
its records, files, keys and sessions. Nothing is charged after the close:
a plan stops renewing at once, and a renewal charge already on its way to
the card when you close finishes first, then the close takes effect. When
the organization is deleted its plan ends before anything else goes, so a
deleted organization never renews or accrues. The ledger and the audit entry that
says it was deleted are kept. Backups are their own matter:
[what they hold](backups-and-restore).

On a self-hosted install without a database the same delete also removes the organization's keys, people,
links, invites and sign-in codes from the install's own files, and retires its name: no new organization is
given that name again on the install, so a link, key or sign-in asked for before the delete can never
land in a later organization of the same name. An install that has deleted an organization stays set up even with no
person left: its first-sign-up page and setup key do not open again (start over with a new data folder).

When a run fails because a platform security control stopped it, the run
says only that — *This step was stopped by a platform security control* —
never what was seen or how. What the control recorded is security evidence
and is kept with it.

## People

Four roles, least privilege by route, one owner. See
[Organization and access](organization-and-access). Sessions are revocable; API keys carry a
role, can be given an end and rotated, show when they were last used, and
cannot act as a named person. The organization's
[audit log](organization-and-access#audit-log) records who did what — secrets by
name only — for the owner and admins to read or export. Support can view an
organization only [read-only, for thirty minutes, with a reason the customer
reads](organization-and-access#support-access).

Signing in, in particular:

- until a login has confirmed its email address, it can sign in and look
  around but cannot make anything that would outlast a password reset: no
  API keys (including the one `foldrun login` makes), no two-factor sign-in,
  no connected apps (MCP OAuth or machine clients), no organization invites, no
  public file links and no webhook URLs, through the API or on a dashboard
  page (it sees that links and hooks exist, not their tokens). Files an
  agent publishes under `storage/public` are the project's, not a person's:
  their links are made by the project and listed in the project's storage,
  so they are not held back and a reset does not end them. The answer is a `403` with `code: "email_unconfirmed"`. Anyone can
  sign up with someone else's address; when the real owner of that inbox
  first proves it with a password reset, every session ends and whatever the
  login made before is revoked — its API keys, connected apps and pending
  invites, and app approvals not yet exchanged — and a second factor it
  enrolled is removed. Any reset also voids an app approval made with the
  old password that has not been exchanged yet. Whether an address
  must be confirmed is the install's setting, never an organization's: always on
  foldrun's hosted platform, on any install with its own mail sender, and
  where `FOLDRUN_REQUIRE_EMAIL_CONFIRMATION=1`; a self-hosted install that
  cannot send mail can never confirm anyone, so there nothing is held back.
  Opening a confirmation link confirms nothing: it shows the address and a
  button, so a mail scanner that opens every link in a message cannot
  confirm a stranger's sign-up for you (the email-change link likewise moves
  nothing until its button is pressed). The page, and the mail, tell anyone
  who did not sign up to reset the password instead of confirming. Known
  limits: a person who presses Confirm on a sign-up that was not theirs,
  or a mail scanner that goes further and submits the forms it finds,
  leaves the first signer's session and password in place;
- sign-in codes, reset links, address confirmations, invites and security
  notices always go out through the platform's own mail sender, never an
  organization's own: each carries a secret that signs someone in, and the
  organization's mail provider must not be able to read a member's. On the hosted
  platform it fails closed when its own sender is missing; only a
  self-hosted install with no sender of its own uses the organization's;
- a password reset or change, two-factor sign-in turned on or off, and a new
  API key each send a notice to the person's address;
- signing out ends the session on the server, not just in the browser;
- changing your password or login address, or turning two-factor sign-in
  on, signs out every other browser;
- a two-factor code works once; replacing a second factor means turning it
  off first, which needs the password and a code;
- wrong passwords are counted per organization and per caller: someone failing
  as you locks out only their own address, never yours; a guesser spread
  over many addresses meets a ceiling for the organization, and you are mailed
  when it is reached (this needs `FOLDRUN_TRUST_PROXY`, so callers can be
  told apart — without it the count is per organization, from anyone);
- the sign-in page also offers an emailed code in place of the password. It
  is a six-digit code, kept only as a keyed hash, good for five minutes and
  once, and it works only in the browser that asked for it. Three wrong
  guesses spend that code; a hundred wrong in a row pause code sign-in for
  fifteen minutes (the password still works). Asking for a code answers the
  same for every address, so it cannot be used to find out who has an
  organization, and at most six codes an hour are mailed to one address from one
  caller (thirty across callers). Only an
  address already confirmed can use it, and signing in this way never
  confirms an address: an organization whose address is not confirmed yet is
  mailed the password-reset link instead of a code, and setting a password
  there confirms it (and ends any other session on the organization). The code replaces the password, not the second
  factor: with two-factor sign-in on, you are still asked for that code.
  Profile → Sessions shows which way each session signed in;
- signing in with GitHub or GitLab reads only the provider's verified
  primary address and its id for you, and revokes the provider's token at
  once. An address that already has a login is linked only after you sign
  in once with the code mailed to it, in the same browser, so adding your
  address to someone else's GitHub account gets them nothing; the
  two-factor code is still asked ([Organization and access](organization-and-access#signing-in-with-github-or-gitlab));
- a passkey signs you in with your device's own lock (fingerprint, face or
  PIN) and no address typed. Add one in Profile → Passkeys; each is made for
  the site you add it on (foldrun's and CloudAgent's dashboards each have
  their own) and kept as a public key only. Every use asks the device for
  your fingerprint, face or PIN, so a passkey counts as two factors and no
  two-factor code follows it. Adding or removing one needs a sign-in in the
  last ten minutes, and each change is mailed to you. A challenge is used
  once, lives five minutes, and is answered only from the browser that asked
  for it; a passkey whose counter goes back (a copied device) is refused.
  A password reset removes every passkey, as it unlinks GitHub and GitLab,
  so one added by whoever had the organization is gone; losing every passkey
  loses nothing: the emailed code still signs you in;
- a mobile number signs in like the emailed code, with a code texted to it:
  the same six digits, five minutes, three tries, once, and only in the
  browser that asked. The sign-in field reads "Email or mobile number" where
  the dashboard's site texts codes: CloudAgent's through Kavenegar, foldrun's
  through Twilio; a site whose provider is not set up offers no number at
  all. A number is added in Profile → Mobile number with a code texted to it
  (a sign-in in the last ten minutes, a confirmed address, a notice mailed to
  you); one number belongs to one login. At most five codes a day are texted
  to one number and two hundred a day from one network address, beside the
  emailed code's hourly limits; asking answers the same whether the number
  has a login or not, and nothing is texted to a number nobody holds. Logs
  and the audit trail keep a masked number (`+98912***67`), never the whole
  one or a code. A password reset forgets the number, as it removes
  passkeys. Where the site texts codes, signing up asks for an email and a
  mobile number, each proved by its own code, and no password; the organization is
  named from the address and renamed in organization settings;
- a password reset mails at most three links an hour to one address (the
  links sent in place of a code count too), and
  one caller can use at most a small share of the install's hourly reset
  mail, so nobody can spend everyone else's;
- a reset link works once, even when it is opened twice at the same moment:
  the new password, the confirmed address and the end of the sessions open
  at that moment are written together or not at all. A sign-in that was
  waiting for its two-factor code when the password was reset has to start
  again. On an install with no database, sessions are signed cookies with no
  record to end, so a reset there does not sign out other browsers, and the
  once-only guarantee holds for one server process;
- ten wrong two-factor codes in a row pause codes from the app for up to a
  day and mail the person — a backup code still signs in, and the pause
  lifts by itself;
- changing your login address only mails the new address a link, and the
  move happens when that link is clicked; asking answers the same whether
  or not the address already has a login, so it cannot be used to find out
  who has an organization. An install that can send no mail refuses the change
  until mail is set up, rather than moving the login unconfirmed;
- the sign-in forms refuse a request from another site, and `?next=` only
  ever leads to a page on the same site;
- `foldrun login` asks you to type the code your terminal shows — a link
  with the code in it, sent by someone else, cannot sign their machine in
  as you. The page shows when and from which network the terminal asked,
  warns when that is not the network you are on, and a request more than
  ten minutes old can no longer be approved;
- before the first sign-up, a self-hosted install's setup token guards key
  minting as it guards sign-up;
- only the organization's owner can set, rebind or remove the organization's
  `RESEND_API_KEY` and `EMAIL_FROM`, because that sender carries the
  organization's notifications (and, on a self-hosted install with no sender of
  its own, everyone's reset links) — whether through the secrets API or an OAuth connect. The
  owner means the owner signed in, in the browser: no API key can, not even
  the one their own `foldrun login` made (since 5 November 2026), so a
  leaked laptop key cannot repoint the reset mail and take the organization;
- a key rotated by a caller that is no person (a key known only by its
  label) acts as nobody, never as the rotated key's owner;
- a member or key limited to some projects cannot change what every
  project shares — the library, the organization's AGENTS.md defaults, its
  model provider, its OAuth apps, the API version pin — nor people who work
  outside its projects, and does not read the other projects' provider
  blocks or charges, nor the organization's billing details.

Frontmatter is YAML only: a file opened with `---js` (which some parsers
run as code) is refused.

## The dashboard in your browser

Every page is sent with an enforced Content-Security-Policy: scripts run
only with that response's own nonce (a fresh one per request) or when one of
those scripts loads them, and nothing is loaded from another site. Plugins,
framing by another site, a changed `<base>` and forms posting elsewhere are
refused. Pages are not cacheable, and also carry `X-Frame-Options: DENY`,
`nosniff`, COOP and CORP. HTML and SVG you store are never rendered on the
dashboard's origin. A self-hosted install can switch the policy to
report-only with `FOLDRUN_CSP` ([Environment](environment)).

## Your terminal

The CLI prints what a platform sends it — agents' replies, logs, files,
release notes, errors — and a terminal obeys escape sequences hidden in
text: it can move the cursor and overwrite a line, clear the screen, retitle
the window, write your clipboard, or show a link that goes somewhere else.
So nothing the CLI prints carries them. The only ones that get through are
the CLI's own colours, and every other control character but newline and
tab is removed, on a terminal and through a pipe alike. Content you asked for
byte for byte — `foldrun source cat`, `storage cat`, `library cat`, a
download or CSV to stdout, `api spec` — is exact when it goes into a file or
another program, and filtered like everything else when it lands on a
screen. `--json` is exact too: JSON writes control characters as escapes.

## What is still yours to think about

- A model reading a web page reads whatever is on it. Give the agent the
  narrowest tools its job needs, and put a gate before anything irreversible.
- A tool with write access to a third party — your repository, your CRM —
  is a write. Scope the credential to what the tool must do.
- Bring-your-own-key credentials are yours; the platform stores them sealed
  and hands them to your agents, and never sees the bill.
- The CLI on your machine runs agents as you, in your project, unless
  `FOLDRUN_RUN_ISOLATION=container` is set. That is your laptop and your
  call. See [Running it yourself](self-hosting).

## Reporting a vulnerability

Write to **hello@foldrun.io** with "security" in the subject. Do not open a
public issue. The same address is in `/.well-known/security.txt` on
foldrun.io and on the platform. Scope, what we will not pursue you for, and
the response targets are on the
[security page](https://foldrun.io/security/#report).

## Subprocessors and the DPA

The vendors that process customer data for the hosted platform — and the
integrations that only run when *you* configure them with your own key —
are listed at [foldrun.io/subprocessors](https://foldrun.io/subprocessors/).
A data processing agreement is drafted at
[foldrun.io/dpa](https://foldrun.io/dpa/); it is under legal review and not
yet offered for signature.

Whether the platform is up, and any incident, is on the status page — see
[Status and incidents](status).
