<span id="team-and-access"></span>

# Organization and access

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
| **owner** | + billing; make and unmake admins; transfer the organization |

There is exactly one owner: the organization's creator until they transfer it.
Transferring asks for the owner's password again, and a code from their app
when two-factor authentication is on — a session left open is not enough to give the
organization away. The owner is never re-roled or removed — transfer first. Nobody changes their
own role, and an admin cannot make or remove another admin: an admin who can
promote peers is an owner by another name.

A refused call answers `403` with the role that was needed.

### Instructions are an admin's

What the organization or a project tells every agent and every coding agent is
one permission, `instructions:write`, held by admins and the owner:

- the organization's `AGENTS.md` (`PUT /v1/organization/agents-md`);
- the text of a project's `AGENTS.md` (below);
- the shared **library** — skills, knowledge, tools, hooks and the
  rest of `library/`: creating, writing or deleting one, installing from the
  gallery, and moving a project's file to shared.

The library is every project's, so *reading* it (for example, `GET /v1/organization/tools`, its
history and the gallery) also takes a key, app or member with every project: one
limited to some projects gets a `403`. Mint an organization-wide key (or approve an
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
project's settings, a save in the editor (`PUT …/source`), `cloudagent deploy`,
an import, or a restore to an older point. So does the **text of a
project's `AGENTS.md`** (below the frontmatter): it is the project's
instructions, which every agent and every coding agent on the project reads,
so only an admin changes it. The block the CLI keeps there for coding tools
(between `` and its end marker) is not part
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

An admin with access to every project can patch organization frontmatter defaults
with `PATCH /v1/organization/defaults`. To update the instructions body or replace
the whole organization `AGENTS.md`, use organization deploy or `PUT /v1/organization/agents-md`.

## Scoped members

A member can be limited to some projects. The customer whose desk lives in
one project sees that project's runs and files and nothing else; the
sidebar, Find, the runs list and the approvals banner all filter to their
scope. Scope is set on the invite and changed per member later.

Secrets and OAuth connections follow the scope too. A scoped member or key
sees and changes only its own projects' secrets and connections: not
another project's, and not the organization-level ones, which belong to
everyone's projects at once.

A key limited to some projects isn't shown the organization's credit balance
either. It is still told when runs are refused because credits ran out.

## Receiving project move offers

When project move offers are enabled, switch to the receiving organization
and open **Inbox → Incoming offers**. Owners and admins with access to every
project can review the source project, what transfers, what must be
reconnected, and how many members would have access under the destination's
current grants. Sign in again before accepting if your session is older than
15 minutes. You can decline or propose a different project name. The sender
confirms a new name before you accept.

Project offers expire after seven days while awaiting a decision. Acceptance
starts execution when the operator enables it. Receiving admins get the
setup checklist in the Inbox when the paused project arrives. The receiving
organization's existing roles govern access. Review access there and reissue
project credentials and grants before resuming. See [Move a project](projects#move-a-project)
for the sender's steps and the status of an offer.

## Invites

An invite carries a role, a project scope, and usually an email address it
is bound to — only that address can accept it. It is sent through the
organization's email connection, or returned as a link to pass on yourself; an
invite with no address is a link for one person, whoever opens it first.

- **It works once.** Joining on it uses it up, in the same write that
  creates the member; a second person, or the same person again, is refused.
  It lasts seven days.
- **One login, several organizations.** Someone who already has a login does not
  make a second one: they sign in and join, keeping their own organization, and
  move between organizations from the organization menu. Only an address with no login
  signs up. The form answers the same either way, so an inviter never learns
  whether an address is a customer; the one thing it says is "already a
  member of this organization".
- **Two links, one invite.** The link in the mail proves the address (it
  reached that inbox): a sign-up through it starts with the address
  confirmed, and it sends a person who has a login straight to sign in. The
  copy link, which the inviter may hand over another way, proves nothing:
  it shows every address the same page, and a sign-up through it confirms
  the address the usual way. Using, declining or revoking the invite ends
  both.
- **The invited person can say no.** An invite also shows in their inbox
  and organization menu when they are signed in, with **Join** and **Decline**
  (`GET /v1/me/invites`, `POST /v1/me/invites/<id>`, `cloudagent organization invites
  mine | join <id> | decline <id>`). The one who made the invite is mailed
  when it is accepted, declined, or runs out unused.
- **Pending invites are listed.** Organization shows the invites still
  out — the address or "anyone with the link", role, projects, who made it,
  when it expires — with **Send again**, **Copy link** and **Revoke** on
  each. The same list is `GET /v1/organization/invites` (`?all=1` adds accepted,
  declined, revoked and expired ones) and `cloudagent organization invites`.
- **Send again, copy the link.** `POST /v1/organization/invites/<id>/resend`
  (`cloudagent organization invites resend <id>`) mails it again, at most once in ten
  minutes; `POST /v1/organization/invites/<id>/link` (`cloudagent organization invites link
  <id>`) gives the copy link. Both are for a person who could make that
  invite, not a key made by hand, and both are audited.
- **Limits per day.** One address is mailed at most 3 invites a day across
  all organizations, one person makes at most 30 and one organization 100; past that
  the answer is `429` until the day turns.
- **Revoke one** with that button, `DELETE /v1/organization/invites/<id>` or
  `cloudagent organization invites revoke <id>`; its link stops working at once. An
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

On the hosted platform new organizations may be let in a few at a time. The operator
sets how many more people may sign up (the seats); each new organization made through
the sign-up page takes one, and the page shows how many places are left. An
invite to an organization never takes a seat.

When the seats are used up, or sign-up is closed, the sign-up page takes an
email address for the waiting list instead, and mails a note with its place in
line. When the operator adds seats they go to the waiting list first, oldest
first: each person gets an email with a sign-up link that holds a place for
7 days. The link works for that person, on that site (CloudAgent or CloudAgent),
until the date in the email. A link not used by then passes its place to the
next person at the operator's next addition. Seats past the end of the list are
open to anyone. Someone holding an offer who signs up another way, or joins a
organization by invite, uses no second place: the held one goes back. The emails come in
the language of the page the address was left on (English or Persian).

A self-hosted install keeps no waiting list: when its sign-up is closed, the
page says to ask whoever runs it.

From a terminal: `cloudagent signup status` shows whether sign-up is open and how
many places are left; `cloudagent signup waitlist <email>` joins the list. Over
the API: `GET /v1/signup` (`seatsLeft`, `waitlist`) and
`POST /v1/signup/waitlist` ([API](api)).

## API keys

A key is minted with a role (`editor` unless you say otherwise) and acts as
the organization with that role. It can never be wider than the person who made
it: not a higher role, and not a project they cannot open — a key minted
by someone scoped to two projects is scoped to those two. Two things a key cannot do: act against a named
member — inviting, re-roling, removing, transferring need a person,
because a key names an organization and never a who — and exceed its role.

One key is a person: the one your own `cloudagent login` minted on your
machine. From it you can manage the organization — `cloudagent organization invite`, `organization
role`, `organization access`, `organization remove` — and set your own name and timezone
(`cloudagent me name`, `cloudagent me timezone`). It acts at the lower of its role
and yours now, in the projects both allow; a key is never an owner, so an
owner's sign-in here is an admin, and inviting, changing or removing an admin
stays in Organization. The audit log marks each such act `via: foldrun
login`. Transferring the organization, your password, email, two-factor authentication and
sessions stay in the browser. Any other key — one made on the API keys page, a CI key — is refused all of these.
A scoped admin sees and revokes only keys inside its own scope; a key wider
than that, the owner's included, is not in its list.

A key stays no wider than its maker **after** it is made, too. Remove a
member and every key they minted in the organization stops working at once —
the one `cloudagent login` made included. Lower their role, or narrow their
projects, and each of their keys that would now reach more than they can
stops; they mint a new one at their new standing. Each such revocation is
in the audit log (`apikey.revoked`, and `keysRevoked` on `member.removed`).

A CI job or a contractor should hold a key that opens one project —
`cloudagent keys create ci --projects leads`, or the API keys page. (Deploy
keys, for the platform's own git, went with it on 17 October 2026; one
minted before opens nothing.)

A key **is** its organization: the platform reads the organization off the key, so one
organization's key can never reach another's projects. Someone who looks after
several organizations — an agency, a reseller — holds one key per organization and
switches between them; the CLI stores each as a named profile. See
[More than one organization](cli#more-than-one-organization).

An **A2A key** is a key of its own kind, for an outside agent calling your
published flows over [A2A](a2a): one project, the flows it names, and how
many tasks it may have open (`cloudagent keys create partner --a2a --to leads
--flows lead-finder`, or the API keys page). It opens the agent’s card and its inbound RPC endpoint. The management API refuses it, so it can never read runs, change files, approve a gate or
answer a question. It expires, is revoked and rotated like any key, and a
rotated one keeps the tasks its predecessor made.

### Expiry, last use and rotation

A key can be given an end when it is minted — 30, 90 or 365 days, or never
(API keys offers 90 days first; `cloudagent keys create ci --expires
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
the key; `cloudagent keys rotate <id> --grace 1h`; `POST /v1/keys/<id>/rotate`.

**Revoke** ends a key: anything using it stops at once, and it stays in the
list marked revoked. **Delete** removes a key from the list: a live one is
revoked in the same moment, a revoked or expired one just goes. The audit log
keeps the record (`apikey.deleted`). In the dashboard it is the Delete button
on the key; `cloudagent keys delete <id>`; `DELETE /v1/keys/<id>`.

A key is rotated **once**. While the old key runs out its grace it shows
**rotated → <new key>** (in `cloudagent keys ls` too), and rotating it again is
refused with `this key was already rotated to <prefix>…; rotate that one`.
Lost the new key's secret? Rotate the **new** key: that mints another and
ends the lost one. Rotating the old key again would have left the lost key
working.

## Audit log

Settings → Security & audit → Audit log is the organization's record of what people did: sign-ins
(and refused ones), sign-outs and session revokes, password and email
changes, MFA turned on or off, keys minted, rotated and revoked, invites,
joins, role and scope changes, removals and ownership transfers, secrets
set and deleted — **by name, never the value** — deploys, project deletes,
plan and billing changes, the organization export and a close request, and every
time support viewed the organization. Filter by time, action, person or
project, page back, and download it as CSV for an auditor.

The owner and admins who can open every project read it — people, or an
`admin` key. A member or key scoped to some projects cannot: the log is
the whole organization's. It is the caller's own organization, always; another
organization's entries are never in it. Entries are kept 365 days on the hosted platform (an install sets its own) — security
evidence, [how long we keep what](security#what-we-keep-and-for-how-long) —
and go sooner when the organization is deleted. Also `GET /v1/audit` and `cloudagent audit --since 7d --csv`.

What agents did is a different record: every run's trail, under Runs.

## Support access

When you ask for help, CloudAgent support may open your organization **read-only**
to look: your dashboard as the owner sees it, for thirty minutes at most.
They must give a reason, and it lands in your audit log word for word —
"support viewed your organization: Ticket 42: daily flow not starting" — with
another line when the view ends. While it is open every change is refused,
in one place for every route: nothing can be run, deployed, edited,
invited, revoked or paid for, and the organization export is refused too. The
support person sees a bar on every page saying whose organization it is, that it
is read-only, how many minutes are left, and an Exit.

There is no API key or CLI command for this, on purpose: looking inside a
customer's organization is an act a named person owns, from a browser, with a
reason you can read.

## Sessions

Signing in creates a session; your Profile page lists them and revokes any
one of them, which signs that device out without touching the others.
Changing your password or email signs out every other session, and says
how many. Sign-
ins, key use and role changes are written to the organization's audit log.

## Signing in with GitHub or GitLab

See [Signing in to the dashboard](dashboard-sign-in#signing-in-with-github-or-gitlab)
for first-time sign-in, linking and removing a sign-in in your Profile.
For installation settings, see [Environment](environment).

## Appearance

The dashboard comes in light and dark. **Profile → Appearance** picks one:
**System** (the default) follows your computer's light or dark setting,
**Light** and **Dark** stay put whatever it says. The choice is yours alone
— it is kept on your profile, not in the browser, so it follows you to every
browser you sign in on, and the page is drawn in it from the first paint.
The sign-in pages, before anyone is signed in, follow the computer.

The API is `GET` / `PATCH /v1/me/preferences` with `{ theme }`
(from the CLI, `cloudagent preferences set theme dark`; `system` and `light`
the same way). This is the
dashboard's theme. cloudagent, the coding agent in your terminal, has colours of
its own: `/theme` sets the band behind your messages (`auto`, `dark`,
`light`, or any colour with `band #rrggbb`) and its accent, and on a turn on this
computer cloudagent changes them itself when you ask it
([cloudagent's commands](koder#where-and-how-it-works)).
