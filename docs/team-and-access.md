# Team and access

Every member and every API key has a role, and every write route asks for
the least role that may take that action. Reads are open to every role: a
viewer sees everything, including run output and files, because a platform
whose supervisors cannot see what the agents did is not supervised.

## Roles

| role | may |
|---|---|
| **viewer** | read everything — projects, runs and their output, files, history, usage |
| **editor** | + edit files, upload, deploy (to a project that exists — a deploy that makes one is an admin's), push; run, stop, re-run, approve and promote runs; test tools |
| **admin** | + create and delete projects; delete a run from history; write secrets and connect credentials; mint keys; invite, re-role and remove editors and viewers; change the **instructions** (below) |
| **owner** | + billing; make and unmake admins; transfer the account |

There is exactly one owner: the account's creator until they transfer it.
Transferring asks for the owner's password again, and a code from their app
when two-factor authentication is on — a session left open is not enough to give the
account away. The owner is never re-roled or removed — transfer first. Nobody changes their
own role, and an admin cannot make or remove another admin: an admin who can
promote peers is an owner by another name.

A refused call answers `403` with the role that was needed.

### Instructions are an admin's

What the team or a project tells every agent and every coding agent is
one permission, `instructions:write`, held by admins and the owner:

- the account's `AGENTS.md` (`PUT /v1/team/agents-md`);
- the text of a project's `AGENTS.md` (below);
- the shared **library** — skills, knowledge, tools, hooks and the
  rest of `library/`: creating, writing or deleting one, installing from the
  gallery, and moving a project's file to shared.

The library is every project's, so *reading* it (for example, `GET /v1/tools`, its
history and the gallery) also takes a key, app or member with every project: one
limited to some projects gets a `403`. Mint an account-wide key (or approve an
app for all projects) to read it.

An editor still writes everything else in a project: its agents, flows,
skills, knowledge and files. A refused call is a `403` that says admin is
needed; the dashboard hides or greys out the controls.

### A project's policy is an admin's

The keys in a project's `AGENTS.md` that set policy for the whole
project — `budget`, `compute`, `notify`, `network_enforce`, `telemetry`,
`alerts`, `owner`, `judge` and `timezone` (also when written under a
`governance:`, `guardrail:`, `observability:` or `evaluation:` block) — and a
flow's `a2a:`, which decides whether outside agents may call it ([A2A](a2a)) — need
the **admin** role to change, whichever way the file is written: the
project's settings, a save in the editor (`PUT …/source`), `foldrun deploy`,
an import, or a restore to an older point. So does the **text of a
project's `AGENTS.md`** (below the frontmatter): it is the project's
instructions, which every agent and every coding agent on the project reads,
so only an admin changes it. The block the CLI keeps there for coding tools
(between `<!-- BEGIN:foldrun-agent-rules -->` and its end marker) is not part
of it — no agent reads it from the platform (the runner strips it, and a
coding tool reads the copy in the person's own checkout) — and line endings
do not count. An editor can edit every other key,
and may deploy, import or restore anything that leaves those keys and that
text as they are; a change to a key is refused with a `403` that names the
key, a change to the text with a `403` whose `code` is
`instructions_locked`, and nothing is written. Removing
the file, or saving one whose frontmatter does not parse, drops the keys, so
it counts as a change too. A dry run (deploy, import, restore) is not
refused.

Editors can change `model` and `effort` by saving the project's source
(`PUT …/source`) or deploying it. Project settings
(`PATCH /v1/projects/<ws>`) require `project:manage` even for a patch
that changes only those two keys.

An admin with access to every project can patch team frontmatter defaults
with `PATCH /v1/team/defaults`. To update the instructions body or replace
the whole team `AGENTS.md`, use account deploy or `PUT /v1/team/agents-md`.

## Scoped members

A member can be limited to some projects. The customer whose desk lives in
one project sees that project's runs and files and nothing else; the
sidebar, Find, the runs list and the approvals banner all filter to their
scope. Scope is set on the invite and changed per member later.

Secrets and OAuth connections follow the scope too. A scoped member or key
sees and changes only its own projects' secrets and connections: not
another project's, and not the account-level ones, which belong to
everyone's projects at once.

## Invites

An invite carries a role, a project scope, and usually an email address it
is bound to — only that address can accept it. It is sent through the
account's email connection, or returned as a link to pass on yourself; an
invite with no address is a link for one person, whoever opens it first.

- **It works once.** Joining on it uses it up, in the same write that
  creates the member; a second person, or the same person again, is refused.
  It lasts seven days.
- **One login, several accounts.** Someone who already has a login does not
  make a second one: they sign in and join, keeping their own account, and
  move between accounts from the account menu. Only an address with no login
  signs up. The form answers the same either way, so an inviter never learns
  whether an address is a customer; the one thing it says is "already a
  member of this account".
- **Two links, one invite.** The link in the mail proves the address (it
  reached that inbox): a sign-up through it starts with the address
  confirmed, and it sends a person who has a login straight to sign in. The
  copy link, which the inviter may hand over another way, proves nothing:
  it shows every address the same page, and a sign-up through it confirms
  the address the usual way. Using, declining or revoking the invite ends
  both.
- **The invited person can say no.** An invite also shows in their inbox
  and account menu when they are signed in, with **Join** and **Decline**
  (`GET /v1/me/invites`, `POST /v1/me/invites/<id>`, `foldrun team invites
  mine | join <id> | decline <id>`). The one who made the invite is mailed
  when it is accepted, declined, or runs out unused.
- **Pending invites are listed.** Settings → Team shows the invites still
  out — the address or "anyone with the link", role, projects, who made it,
  when it expires — with **Send again**, **Copy link** and **Revoke** on
  each. The same list is `GET /v1/team/invites` (`?all=1` adds accepted,
  declined, revoked and expired ones) and `foldrun team invites`.
- **Send again, copy the link.** `POST /v1/team/invites/<id>/resend`
  (`foldrun team invites resend <id>`) mails it again, at most once in ten
  minutes; `POST /v1/team/invites/<id>/link` (`foldrun team invites link
  <id>`) gives the copy link. Both are for a person who could make that
  invite, not a key made by hand, and both are audited.
- **Limits per day.** One address is mailed at most 3 invites a day across
  all accounts, one person makes at most 30 and one account 100; past that
  the answer is `429` until the day turns.
- **Revoke one** with that button, `DELETE /v1/team/invites/<id>` or
  `foldrun team invites revoke <id>`; its link stops working at once. An
  admin invite is the owner's to revoke, and a member scoped to some
  projects sees and revokes only the invites inside its scope.
- **Other things revoke them too.** A new invite to an address revokes the
  older ones still pending to it. Removing a member revokes every pending
  invite they made and any pending invite to their address — a removed
  member cannot rejoin with an old link. Lowering a member's role or
  narrowing their projects revokes the invites they made that they could
  no longer make. An invite is also checked against its maker when it is
  accepted: if they have left or can no longer grant it, it is refused.
- **Old links are refused.** Invite links made before 29 October 2026 were
  signed statements with no record behind them; they no longer work. Send a
  new invite.

Each revocation is in the audit log as `member.invite_revoked`;
`member.removed` lists `invitesRevoked`, and `member.joined` names the
`inviteId`. A decline is `member.invite_declined`, an invite that ran out
unused `member.invite_expired`, a resend `member.invite_resent` and a copied
link `member.invite_link_copied`.

## Sign-up seats and the waiting list

On the hosted platform new teams may be let in a few at a time. The operator
sets how many more people may sign up (the seats); each new team made through
the sign-up page takes one, and the page shows how many places are left. An
invite to a team never takes a seat.

When the seats are used up, or sign-up is closed, the sign-up page takes an
email address for the waiting list instead, and mails a note with its place in
line. When the operator adds seats they go to the waiting list first, oldest
first: each person gets an email with a sign-up link that holds a place for
7 days. The link works for that person, on that site (foldrun or CloudAgent),
until the date in the email. A link not used by then passes its place to the
next person at the operator's next addition. Seats past the end of the list are
open to anyone. Someone holding an offer who signs up another way, or joins a
team by invite, uses no second place: the held one goes back. The emails come in
the language of the page the address was left on (English or Persian).

A self-hosted install keeps no waiting list: when its sign-up is closed, the
page says to ask whoever runs it.

From a terminal: `foldrun signup status` shows whether sign-up is open and how
many places are left; `foldrun signup waitlist <email>` joins the list. Over
the API: `GET /v1/signup` (`seatsLeft`, `waitlist`) and
`POST /v1/signup/waitlist` ([API](api)).

## API keys

A key is minted with a role (`editor` unless you say otherwise) and acts as
the account with that role. It can never be wider than the person who made
it: not a higher role, and not a project they cannot open — a key minted
by someone scoped to two projects is scoped to those two. Two things a key cannot do: act against a named
member — inviting, re-roling, removing, transferring need a person,
because a key names an account and never a who — and exceed its role.

One key is a person: the one your own `foldrun login` minted on your
machine. From it you can manage the team — `foldrun team invite`, `team
role`, `team access`, `team remove` — and set your own name and timezone
(`foldrun me name`, `foldrun me timezone`). It acts at the lower of its role
and yours now, in the projects both allow; a key is never an owner, so an
owner's sign-in here is an admin, and inviting, changing or removing an admin
stays in Settings → Team. The audit log marks each such act `via: foldrun
login`. Transferring the account, your password, email, two-factor authentication and
sessions stay in the browser. Any other key — one made on the API keys page, a CI key — is refused all of these.
A scoped admin sees and revokes only keys inside its own scope; a key wider
than that, the owner's included, is not in its list.

A key stays no wider than its maker **after** it is made, too. Remove a
member and every key they minted in the account stops working at once —
the one `foldrun login` made included. Lower their role, or narrow their
projects, and each of their keys that would now reach more than they can
stops; they mint a new one at their new standing. Each such revocation is
in the audit log (`apikey.revoked`, and `keysRevoked` on `member.removed`).

A CI job or a contractor should hold a key that opens one project —
`foldrun keys create ci --workspaces leads`, or the API keys page. (Deploy
keys, for the platform's own git, went with it on 17 October 2026; one
minted before opens nothing.)

A key **is** its account: the platform reads the account off the key, so one
account's key can never reach another's projects. Someone who looks after
several accounts — an agency, a reseller — holds one key per account and
switches between them; the CLI stores each as a named profile. See
[More than one account](cli#more-than-one-account).

An **A2A key** is a key of its own kind, for an outside agent calling your
published flows over [A2A](a2a): one project, the flows it names, and how
many tasks it may have open (`foldrun keys create partner --a2a --to leads
--flows lead-finder`, or the API keys page). It opens the agent’s card and its inbound RPC endpoint. The management API refuses it, so it can never read runs, change files, approve a gate or
answer a question. It expires, is revoked and rotated like any key, and a
rotated one keeps the tasks its predecessor made.

### Expiry, last use and rotation

A key can be given an end when it is minted — 30, 90 or 365 days, or never
(API keys offers 90 days first; `foldrun keys create ci --expires
90d`; the API's `expires`). After it, the key is refused with a 401 that
says it expired and on which day. The owner is emailed seven days before any
key ends, once per key.

Every key shows when it was created, when it was **last used** and roughly
from where — the address cut to its /24 (or /48 for IPv6), never the whole
of it. Last use is written at most once a minute per key, so a busy CI key
does not turn every request into a write.

**Rotate** mints a new key with the old one's label, role, projects and
deploy scope — and, if the old one had an end, the same lifetime from today —
and ends the old key: at once, or after a grace of an hour or a day so a CI
job can be moved across first. In the dashboard it is the Rotate button on
the key; `foldrun keys rotate <id> --grace 1h`; `POST /v1/keys/<id>/rotate`.

**Revoke** ends a key: anything using it stops at once, and it stays in the
list marked revoked. **Delete** removes a key from the list: a live one is
revoked in the same moment, a revoked or expired one just goes. The audit log
keeps the record (`apikey.deleted`). In the dashboard it is the Delete button
on the key; `foldrun keys delete <id>`; `DELETE /v1/keys/<id>`.

A key is rotated **once**. While the old key runs out its grace it shows
**rotated → <new key>** (in `foldrun keys ls` too), and rotating it again is
refused with `this key was already rotated to <prefix>…; rotate that one`.
Lost the new key's secret? Rotate the **new** key: that mints another and
ends the lost one. Rotating the old key again would have left the lost key
working.

## Audit log

Settings → Audit log is the account's record of what people did: sign-ins
(and refused ones), sign-outs and session revokes, password and email
changes, MFA turned on or off, keys minted, rotated and revoked, invites,
joins, role and scope changes, removals and ownership transfers, secrets
set and deleted — **by name, never the value** — deploys, project deletes,
plan and billing changes, the account export and a close request, and every
time support viewed the account. Filter by time, action, person or
project, page back, and download it as CSV for an auditor.

The owner and admins who can open every project read it — people, or an
`admin` key. A member or key scoped to some projects cannot: the log is
the whole account's. It is the caller's own account, always; another
account's entries are never in it. Entries are kept 365 days on the hosted platform (an install sets its own) — security
evidence, [how long we keep what](security#what-we-keep-and-for-how-long) —
and go sooner when the account is deleted. Also `GET /v1/audit` and `foldrun audit --since 7d --csv`.

What agents did is a different record: every run's trail, under Runs.

## Support access

When you ask for help, foldrun support may open your account **read-only**
to look: your dashboard as the owner sees it, for thirty minutes at most.
They must give a reason, and it lands in your audit log word for word —
"support viewed your account: Ticket 42: daily flow not starting" — with
another line when the view ends. While it is open every change is refused,
in one place for every route: nothing can be run, deployed, edited,
invited, revoked or paid for, and the account export is refused too. The
support person sees a bar on every page saying whose account it is, that it
is read-only, how many minutes are left, and an Exit.

There is no API key or CLI command for this, on purpose: looking inside a
customer's account is an act a named person owns, from a browser, with a
reason you can read.

## Sessions

Signing in creates a session; your Profile page lists them and revokes any
one of them, which signs that device out without touching the others.
Changing your password or email signs out every other session, and says
how many. Sign-
ins, key use and role changes are written to the account's audit log.

## Signing in with GitHub or GitLab

Where the platform's operator has registered them, the sign-in and sign-up
pages offer **Continue with GitHub** and **Continue with GitLab**, and the
CLI offers `foldrun login --with github` (or `gitlab`). foldrun and
CloudAgent each use their own registration, chosen by the address you are
on; a provider that is not registered is simply not shown.

- foldrun reads only your **primary, verified** email address and the
  provider's id for you, then hands the provider's token back at once: it
  is never kept. An address the provider has not verified is refused.
- **A new address** signs up: your team is made (its brand is the site you
  are on), the address counts as confirmed, and the provider account is
  linked to your login. This is the browser's only; the CLI signs in.
- **An address that already has a login here** is never signed in on the
  provider's word alone. The first time, you are asked to sign in once with
  the code mailed to that address, in the same browser; that links the
  provider account, and from then on the provider signs you in (even after
  you change the address at the provider).
- Two-factor authentication still applies: with an authenticator on, you are asked
  for its code after the provider, in the browser or in the terminal.
- A sign-in this way shows as `github` or `gitlab` under Profile →
  Sessions, and `identity.linked` in the audit log records each link.
- `foldrun login --with gitlab` asks the platform, which asks GitLab with
  the application's secret: the secret never reaches your machine. Only a
  login already linked signs in from the terminal.
  Every terminal signed in this way is mailed to your address: a device
  code approved for someone else gives them a key, so a mail you did not
  expect means revoke that key.
- A password reset ends every GitHub and GitLab link (`identity.unlinked`);
  link again by signing in with the provider and the emailed code.
- **Profile → Security → Signed in with GitHub or GitLab** lists your links
  (`foldrun me sign-ins` in the terminal) and removes one. Removing is done
  signed in, in the browser: a key, even your own `foldrun login`, never
  changes how you sign in. Any link may go where the platform can mail you a
  sign-in code, since that code is always a way back in; an install that
  cannot mail one keeps your last link. Removing a link also signs out your
  other sessions that signed in through that provider (the browser you use
  stays signed in). Each removal is `identity.unlinked` in the audit log. Your team's connected repositories are a
  separate grant and are not touched.

The operator's side — the settings `auth.github_client_id`,
`auth.gitlab_client_id` (and their `_cloudagent` twins, `auth.gitlab_url`
for a self-managed GitLab) and the secrets beside them — is in
[Environment](environment). The callback to register is
`https://<dashboard>/auth/github/callback` (or `/auth/gitlab/callback`),
with the device flow switched on.

## Appearance

The dashboard comes in light and dark. **Profile → Appearance** picks one:
**System** (the default) follows your computer's light or dark setting,
**Light** and **Dark** stay put whatever it says. The choice is yours alone
— it is kept on your profile, not in the browser, so it follows you to every
browser you sign in on, and the page is drawn in it from the first paint.
The sign-in pages, before anyone is signed in, follow the computer.

The API is `GET` / `PATCH /v1/me/preferences` with `{ theme }`
(from the CLI, `foldrun preferences set theme dark`; `system` and `light`
the same way). This is the
dashboard's theme. koder, the coding agent in your terminal, has colours of
its own: `/theme` sets the band behind your messages (`auto`, `dark`,
`light`, or any colour with `band #rrggbb`) and its accent, and on a turn on this
computer koder changes them itself when you ask it
([koder's commands](koder#where-and-how-it-works)).
