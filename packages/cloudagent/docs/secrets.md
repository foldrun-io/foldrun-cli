# Secrets

A secret is a value an agent may use and must never see written down. It is
stored in the platform's vault, named in an agent's `secrets:` list, and
handed to that agent's scripts as an environment variable at run time. It is
never written into the project, never printed into a prompt, and never in
git — which is what makes a project safe to commit.


## Setting one

```sh
cloudagent secrets set STRIPE_KEY               # this project's; prompted, never echoed
cloudagent secrets set STRIPE_KEY --organization     # the organization's, shared by every project
cloudagent secrets set STRIPE_KEY --site api.stripe.com   # bound: never in a sandbox (below)
cloudagent secrets ls
```

In the dashboard, use **Project Settings → Secrets** for a project secret or
**Organization Settings → Secrets & connections** for an organization secret.
The form's first type, **Text or link**, is any plain value: the link of a
Google Sheet, a chat id, a setting. **API key / token** is the same kind of
value with the sites it may be sent to. A script that opens a link needs
**Text or link**: under **API** it would get the path of a curl command, not
the address.

To set the project secret over the API:

```sh
PUT /v1/secrets?project=blog-desk   { "name": "STRIPE_KEY", "value": "sk_live_…" }
```

`PUT` takes a name plus exactly one shape:

| shape | for |
|---|---|
| `value` | a string — an API key, a password |
| `file` | a PEM, a certificate, a service-account JSON |
| `oauth2` | a connected third-party organization (see below) |
| `service_account`, `ssh`, `api` | structured credentials the platform knows how to present |
| `client_cert` | a certificate and key for mutual TLS, presented by the egress proxy |
| `identity` | keyless cloud access: an audience, and tokens the platform signs (below) |

Reads return which secrets exist, never their values.

A **service account** is a key file that signs its own token request. It
acts as itself, or — with **Act as** (`subject`) — as a user the provider
lets it act for (RFC 7523's grant subject; for Google, domain-wide
delegation, which a Project admin grants in their own console). Each
subject gets its own token.

An **`api`** connection is a base URL and the headers that go with it. A
script that declares it gets, in `$NAME`, the path of a ready-made curl
command that sends those headers (`"$NAME" /v1/charges`), not the address. For
an old system that wants **HTTP Basic**, give a username and password
instead of an `Authorization` header: the platform builds the header (RFC
7617, UTF-8), refuses a colon in the username, needs an https base URL, and
masks the password and the encoded header in every trace — as it does every
header value of an `api` connection.

A **client certificate** (mutual TLS) is a PEM certificate, its key and an
optional passphrase; the key must belong to the certificate or it is
refused. Bind it to the **exact hosts** it is for (`cloudagent secrets sites
NAME api.bank.example` — no wildcards): the egress proxy presents it on its
own connection to those hosts, and the sandbox never holds the key. Two
certificates bound to one host is refused, not guessed. A redirect to
another site never carries it. Unbound, it stays out of the sandbox; save it
with **export** only for an agent that runs without the egress proxy, and it
arrives as files (`$NAME_CERT`, `$NAME_KEY`, `$NAME_PASSPHRASE_FILE`). This
is client authentication with a certificate — not OAuth's certificate-bound
tokens (RFC 8705), which CloudAgent does not do.

## Scopes

A secret lives at the **organization** or in one **project**. An agent looks in
its project first, then the organization; a project secret shadows an organization
one of the same name. The run trace says which scope each secret came from
(`secret DATAFORSEO_LOGIN ← workspace scope`), so a project quietly falling
back to a shared credential is visible rather than silent.

Put a credential at the organization when every project should use the same one
— your model provider, your email sender. Put it in a project when it is
that job's — a customer's Search Console, a CRM key.

### Limited to some projects

An organization secret is open to every project by default. To share one
credential with a few projects but not the rest — the way GitHub limits an
organisation secret to selected repositories — limit it:

```sh
cloudagent secrets set STRIPE_KEY --organization --projects sales,billing   # a new one, limited from the start
cloudagent secrets projects STRIPE_KEY sales billing   # only these two
cloudagent secrets projects STRIPE_KEY                 # which may use it
cloudagent secrets projects STRIPE_KEY --none          # no project
cloudagent secrets projects STRIPE_KEY --all           # every project again
```

A script that read the list first can say so: `--if-projects sales,billing`
(or `all`, or `none`) changes it only while it is still that list, and is
refused (409) when another admin changed it since — what Settings sends as
`ifProjects`.

In the dashboard it is **Projects: all / selected** on the secret's row in
Settings → Secrets & connections, and on the form that adds one; over the API,
`PATCH /v1/secrets { name, projects }` (`null` for every project, `[]`
for none), or `projects` on the `PUT` that stores the value. Given with the
value, the two are saved in one write: the secret is never open to every
project in between. "All" includes projects made later. Every other project finds the
secret **not set**, exactly as if it had never been stored: a run reports it
missing, a tool test and a `notify:` or `telemetry:` header leave
`${NAME}` unfilled, the egress proxy has nothing to fill, an MCP server does
not get it, a notification email it sends does not go out through the
organization's `RESEND_API_KEY` or `EMAIL_FROM` (the platform's sender is used, if
there is one), and the project's secret list and the editor's completions
leave it out. A project's own secret of the same name still works there.

A limit applies to runs that **start after it**. A run already going keeps
what it was given when it started — values in its sandbox, and the ones the
egress proxy fills for it — so stop a running one to cut it off at once.

The names must be projects that exist. Renaming a project carries its
place on every list; deleting one takes it off first, so a new project
given the old name inherits nothing. If a secret limited to it cannot be read
with the platform's keys, the rename or delete is refused and names it — set
it again or delete it, then try again. Only an admin with access to every
project sets the limit, and the organization's `RESEND_API_KEY` and `EMAIL_FROM`
stay the owner's, signed in (no key, not even `cloudagent login`). The organization's own uses of a secret — its model key in
Settings → Models, and the mail the platform sends for the organization (password
resets, invites, billing) — are not a project's and are not limited. A new
value or a new site binding keeps the limit. Limiting a secret seals the list
with the value, like `sites` (see [How they are kept](#how-they-are-kept)),
whatever form the secret was stored in before: a list changed on disk makes
the secret unreadable, never open to everyone.

On a platform you run yourself, set limits only once every pod — web,
worker and egress proxy — runs a version that has them: an older one cannot
read a limited secret, and one that stores a new value over it drops the
limit.

## Before a flow's first run

A flow that has never completed a run is not started by its trigger while a
secret its agents or their tools declare is not set in the project or the
organization: the run could only fail. The flow's page and `cloudagent flow show
<flow> --to <project>` list what is left to add, the trigger log says it on
each fire, and one notice goes out when the list changes. A run you start by
hand is never held, and neither is a `trigger: once` flow, whose one moment
would pass. Once a flow has completed a run it is never held for this again,
and a flow whose older runs are no longer kept counts as one that has. Keys CloudAgent supplies (web search and browser providers, the model)
do not count, and if the vault cannot be read the flow starts.

## How an agent gets it

```yaml
---
name: enricher
tools: [crm_lookup]
secrets: [OI_CRM_API_KEY]
---
```

The agent's scripts see `OI_CRM_API_KEY` in their environment and nothing
else. The model never sees the value: it sees that a tool exists, calls it,
and the script reads the variable. The assembled prompt names which secrets
are available and says, in as many words, never to print or write them.

A `verify:` command on a flow line runs with the same environment, so a check
can call the same API the agent did.

A value with a line break in it — a PEM key, a service-account JSON — cannot
travel as an environment variable. It arrives as a file instead: a
private file in the agent's copy of the project, with the variable holding
its path, and the run log names the secret that was handed over that way.

## Where the value actually is

On a cluster, the value is usually not in the sandbox at all. The worker
holds it and hands the agent's sandbox an address of its own — the **egress proxy** —
and every `http` tool and the model call itself send their requests through
it with `${NAME}` still in the header. The proxy fills the placeholder on
the way out, for the one host that secret was granted to, and forwards.
The value exists in the worker's memory and on the wire to the provider; a
program in the sandbox that reads its environment finds `RESEND_API_KEY`
set to the literal text `${RESEND_API_KEY}`. An oauth2 or service-account
secret is exchanged for a live token at the proxy too, so the recipe never
crosses either.

Script tools are the exception, because a script may need the value in
process — the browser seeding a site's cookies, an ssh key. An agent that
is granted such a script gets its declared secrets **materialised** into the
sandbox as real values, and the run trace says so:

```
secrets: MEDIUM_COOKIES, RESEND_API_KEY materialised in the sandbox for browser; api tools and the model key go through the egress proxy
```

A script that sends through the proxy itself declares it, and then gets the
placeholders like everything else:

```yaml
---
name: crm_sync
description: Sync updated contacts with the CRM.
run: sync.py
secrets: proxied      # reads FOLDRUN_EGRESS, sends ${NAME} in its headers
---
```

The proxy is an allowlist, not a door: an agent may send only to the hosts
its declared tools and provider name, and `${STRIPE_API_KEY}` in a request
to api.resend.com stays literal. Every request through it is one line in
the trace — `egress: POST api.resend.com/emails → 200 (312ms)
[RESEND_API_KEY]` — and the model's own calls are grouped, `× 34`. Leases
live in the worker's memory, or in Redis when the install has one — as
ciphertext under the organization's key, six-hour expiry — so a request may
land on any worker behind the Service and still find its lease. Without
a proxy configured (the CLI, a compose install without
`FOLDRUN_EGRESS_URL`) an agent's sandbox gets everything materialised, as it always did.

## Bound to sites

A secret can be **bound** to the sites it is for. A bound secret never
enters a sandbox, whatever the agent is granted — Bash, a script tool, a browser.
The sandbox holds `${NAME}`; the [egress proxy](network#how-it-is-held), which
every program's HTTPS goes through, fills it in requests to those sites and
no other. This is how Anthropic's cloud sandboxes attach a network secret,
and it closes the gap above: an agent with Bash used to get every declared
secret's real value.

```sh
cloudagent secrets sites DATAFORSEO_PASSWORD api.dataforseo.com
cloudagent secrets sites DATAFORSEO_PASSWORD             # what it is bound to
cloudagent secrets sites DATAFORSEO_PASSWORD --clear     # unbind it
```

In the dashboard, choose **Bind to sites** under the secret in **Project Settings → Secrets**
or **Organization Settings → Secrets & connections**, depending on where it is stored.
For a project secret, the API equivalent is:

```sh
PATCH /v1/secrets?project=blog-desk   { "name": "DATAFORSEO_PASSWORD", "sites": ["api.dataforseo.com"] }
PUT   /v1/secrets?project=blog-desk   { "name": "…", "value": "…", "sites": ["api.dataforseo.com"] }   # set and bind at once
```

A **remote MCP server**'s `headers:` and `url:` work the same way: bind the
key to the server's host and the sandbox's copy of them holds `${NAME}`,
filled by the proxy on the way to that host alone ([MCP](tools#mcp--someone-elses-tools)).

The sites are the most a bound secret is ever filled for: an `apis:` base,
an MCP server or a remote on another host does not get it, and the run says
so. A local (stdio) MCP server, which runs in the sandbox, gets `${NAME}` in
its env, never the value; a browser vendor's key keeps the sites the vault
gave it. A bound secret is filled over https only, never into a plain
`http://` request, and never for the proxy's own machine (`localhost`,
`127.x`): a server there cannot use a site-bound secret. That holds for the
address the request connects to, not just the name it uses, and on an install
with `FOLDRUN_EGRESS_ALLOW_PRIVATE=1` too; a client certificate and a WebSocket
are held to it the same way. A `provider:` block's token keeps the sites of
the secret it came from: one bound to another site is not sent to the model. An agent with no egress proxy to fill it (an install without one, or an
agent that browses with an open network) does not get the value either: the secret is withheld,
and calls that need it fail saying why. Site binding is enforced at the
sandbox; a run with no sandbox (a local `cloudagent run`, a self-host without
one) is the host's own process, with the host's own trust.

What a program in the sandbox writes is unchanged; it sends the placeholder
where the value would go:

```sh
curl -H "Authorization: Bearer $HUBSPOT_TOKEN" https://api.hubapi.com/crm/v3/objects/contacts
curl -u "$DATAFORSEO_LOGIN:$DATAFORSEO_PASSWORD" https://api.dataforseo.com/v3/serp/...
```

The proxy fills `${NAME}` in the request's URL and headers, and inside a
`Basic` Authorization header (which `curl -u` sends base64'd). To do that
for a bound site it ends the TLS connection itself, with a certificate from
the install's **egress CA**, which the sandbox trusts: the pod's start puts
that CA in a bundle and points `SSL_CERT_FILE`, `REQUESTS_CA_BUNDLE`,
`CURL_CA_BUNDLE`, `PIP_CERT`, `GIT_SSL_CAINFO` and `NODE_EXTRA_CA_CERTS` at
it. Only bound sites are intercepted; every other site is a tunnel the
proxy cannot read. The CA is derived from the install's key, so every
worker presents the same one, and rotating the key rotates it.

A bound site is always reachable, at every [network](network) level.

Leave a secret unbound when the program needs the value itself rather than
in a request: one that signs requests with it (an HMAC, AWS SigV4), puts it
in a request body, or uses it for something other than HTTP. A file, an ssh
key or an `api` header set cannot be bound — they are unpacked inside the
sandbox. The run trace says which way each secret went:

```
secrets: GA_KEY materialised in the sandbox for bash; DATAFORSEO_PASSWORD bound to sites — filled by the egress proxy, never in the sandbox; api tools and the model key go through the egress proxy
```

<span id="connected-accounts"></span>

## OAuth connections

Some third parties are connected rather than pasted — Google, GitHub,
anything OAuth. Settings → Secrets & connections → Connections walks the consent flow once and stores
the result as an `oauth2` secret; the platform refreshes it. An agent names
it in `secrets:` like any other.

You bring the OAuth app: register it once with the provider (its client id
and secret, and the redirect URL the form shows), save it, and connect. The
form asks for the provider's own authorize and token URLs — CloudAgent keeps no
list of providers — and **Extra authorize parameters**, one `name=value` per
line, for whatever else the provider's docs say its authorize URL takes:
Google issues a refresh token only with `access_type=offline` and
`prompt=consent`, and without one the connection stops when the first access
token expires. The flow's own parameters (`client_id`, `redirect_uri`,
`state`, `scope`, PKCE) cannot be set there. Every
later connection can use the same saved app — choose it under **App** and
type the scopes this connection needs, as the provider spells them. Each
connection keeps its own scopes, so one app serves any number of APIs from
the same provider (an ads API in one secret, a search API in another), and
**Reconnect** asks for that connection's scopes again. The provider decides
what the app may ask for; CloudAgent only carries the words. From a terminal:
`cloudagent connect NAME --client <saved app> --scopes "<scopes>" --to <project>`.

How a connection is kept safe, whatever the provider:

- **PKCE** (S256) is on for every connection: a code stolen on its way back
  is useless without the verifier only CloudAgent holds. An app with no client
  secret (a *public* app) is allowed — PKCE is then what protects it, and
  its refreshes send no secret. Turn PKCE off only for an app with a secret
  whose provider refuses the parameters.
- **The browser that starts a connection is the one it must come back to.**
  The consent link carries a cookie the callback checks; a link opened in
  someone else's browser connects nothing.
- **From a terminal**, `cloudagent connect --client` opens a page in the
  dashboard where you, signed in, see the secret, the app, the scopes and
  where it will be stored, and accept before the provider is asked.
- **Issuer.** Give a saved app its provider's issuer and the `iss` the
  provider sends back (RFC 9207) must match it; without one, a returned
  `iss` must at least be the authorize URL's own site.
- The flow's own parameters (`client_id`, `redirect_uri`, `scope`, `state`,
  the PKCE pair) cannot be overridden by extra parameters or by a query
  string in the authorize URL.
- A provider that **rotates refresh tokens** sends a new one with each
  refresh; it replaces the old one in the vault, where that secret is kept.

An **MCP server** that signs in with OAuth needs no app of yours: give its
URL (**MCP server — OAuth sign-in** in the form, `cloudagent connect NAME --mcp
<url>`) and CloudAgent finds its authorization server, registers itself, saves
the app as `mcp-<host>` (with the path when there is one) and runs the consent. The connection is bound to the
server's host from the start ([Tools](tools#an-mcp-server-that-signs-in-with-oauth)).

Every kind of OAuth, and what CloudAgent does about each, is listed in
[OAuth support](oauth).

### Discovery from an issuer

Most providers publish their own OAuth metadata. Type the provider's
**Issuer** (`https://login.example.com`, `https://accounts.google.com`, a
Keycloak realm URL) and press **Discover**. CLI: `--issuer`. The form then
fills in the authorize and token URLs and how the app signs in at the token
URL. It also keeps the revocation, device sign-in and pushed-request (PAR)
endpoints when the provider has them. CloudAgent refuses what it reads when:

- the document names another issuer (RFC 8414 §3.3);
- an endpoint is not https;
- the provider lists its PKCE methods without S256.

If the provider says it sends `iss` with every answer (RFC 9207), a callback
without it is refused. Either way, an `iss` that comes back must be the
issuer's own.

When the provider has a pushed authorization request endpoint (PAR, RFC
9126), CloudAgent uses it. The consent's parameters go to the provider first,
signed in as at the token URL. The browser then carries only the client id and
a one-time `request_uri`, so nothing in the browser can change or leak them.
Providers that require PAR need this; every other provider accepts it.

### Sender-constrained tokens: DPoP and client certificates

Some providers bind a token to something only CloudAgent holds, so a copied
token is useless:

- **DPoP** (RFC 9449; Bluesky/atproto, Okta's DPoP mode). Turn on
  **DPoP-bound tokens** for the app (CLI: `--dpop`). Each connection gets a
  key of its own. Its refreshes carry a proof signed with that key, and so
  does every call that uses the token.
- **A client certificate** (mutual TLS, RFC 8705; banks, FAPI). Choose
  **client certificate** as how the app signs in at the token URL and paste
  the certificate and its key (CLI: `--token-auth mtls --cert-file … --key-file
  …`). The certificate is presented to the token URL, and on the calls the
  token is bound to.

Use these connections through a [site binding](#bound-to-sites). The egress
proxy then makes the proof for each call, or presents the certificate. The
sandbox holds only the placeholder, never the key. A server that asks for a
DPoP nonce gets its nonce in the next proof.

### Token exchange

A downstream service may accept only a token made for it: another audience,
fewer scopes. A **token exchange** secret (RFC 8693) is a recipe for one. It
names another secret, the subject, whose live token it trades at a token
endpoint for the narrower one. Use **OAuth — token exchange** in
Connections, or `cloudagent secrets set NAME --kind token-exchange --token-url …
--client-id … --subject-secret UPSTREAM --audience … --scopes …`. Declare the
subject beside it in the agent's `secrets:` (otherwise it is looked up at the
same scope). Each use makes the subject live first, then trades its token;
the result is cached until it expires. The subject may be any token secret,
including an `oauth2` or service-account one, but not another token exchange.

### Connect with a code

Some places have no browser to send a consent through: a terminal over ssh,
or a provider that will not redirect to your address. If a saved app's
provider has a device authorization endpoint (RFC 8628; Discover finds it),
the form shows **Connect with a code**. It gives you a short code and a page:
open that page on any device, sign in as the organization that owns the resource,
and type the code. CloudAgent stores the grant the moment the provider says yes,
exactly as a browser consent would. From a terminal:
`cloudagent connect NAME --client <saved app> --device`, or `cloudagent connect
NAME --device --issuer <url>` for an app that is not saved.

### Revocation

A provider that has a revocation endpoint (found by discovery, or given with
`--revoke-url`) is told when a connection ends (RFC 7009):

- **deleting** the secret revokes its refresh token, then its access token;
- **reconnecting with a different app** revokes the old app's grant once the
  new one is stored.

Two cases are left alone, because some providers (Google among them) revoke
every token a person gave one app at once:

- reconnecting with the same app;
- deleting one of several connections made with the same app.

Revoking in either case would end the connection you are keeping.

The secret is deleted first. A provider that is down or refuses never keeps
it, and the dashboard and `cloudagent secrets rm` say so, so you can revoke the
app's access in the provider's own settings.

### How the app signs in at the token URL

The client secret goes to the provider's token URL every time a code is
traded or a token refreshed. Providers take it one of two ways, and the form's
**Client authentication at the token URL** (CLI: `--token-auth`) says which:

| Setting | What is sent | Who wants it |
|---|---|---|
| in the form body (default) | `client_id` and `client_secret` as form fields | most providers: Google, Microsoft, GitHub, LinkedIn, Slack |
| HTTP Basic | an `Authorization: Basic` header (RFC 6749 §2.3.1) | Notion, Spotify, Reddit, Zoom, and any provider whose docs say Basic |
| none | `client_id` only | a public app, which has no secret (PKCE protects it) |
| signed JWT (`private_key_jwt`) | a short JWT signed with the app's private key, no secret at all (RFC 7523) | Microsoft Entra certificate credentials, Okta, FAPI providers |

For a signed JWT, paste the app's private key (PEM or JWK), or leave the box
empty and CloudAgent makes one. If CloudAgent makes it, the form shows the public
key (a JWK) to register with the provider before you connect. Microsoft Entra
names keys by their certificate, so give the certificate too and the
assertion carries its thumbprint. The private key is sealed like a secret and
never shown again. CLI: `--token-auth jwt` with `--key-file` (and
`--cert-file`) or `--generate-key`.

If the provider answers `invalid_client` when you connect, try the other
setting. The choice stays with the saved app and the secret, so refreshes
and **Reconnect** sign in the same way. Secrets stored before 1 Nov 2026 keep
sending the form body.

Whatever the token URL sends back is read as providers actually write it: JSON
or form-encoded, `expires_in` as a number or a string, and Slack's user token
nested under `authed_user`. Plain fields that come back beside the token,
such as Salesforce's `instance_url`, are kept with the secret.

## Keyless cloud identity

The safest credential is none at all. A cloud that supports workload
identity federation — AWS (`AssumeRoleWithWebIdentity`), Google Cloud
(Workload Identity Federation), Microsoft Entra (federated credentials) —
can trust **CloudAgent's signature** instead of a key you store: an agent's sandbox proves
which organization, project and agent it is, and the cloud gives it a
short-lived credential of its own.

1. In your cloud, trust this install as an OIDC provider: its issuer is
   shown by `cloudagent identity` (and in the Connections form). Pin the
   subject — `account:<organization>:workspace:<project>:agent:<agent>` — at
   least to your organization, and the audience you choose.
2. `cloudagent secrets set AWS_ID --kind identity --audience sts.amazonaws.com`
   (or Connections → Identity). Nothing secret is stored: only the audience.
3. Name it in an agent's `secrets:`. The agent gets **`$AWS_ID_FILE`**: a
   token signed RS256, valid ten minutes, renewed while the agent runs. Point
   your cloud's SDK at it — for AWS, `AWS_ROLE_ARN` and
   `AWS_WEB_IDENTITY_TOKEN_FILE=$AWS_ID_FILE`; for Google, an
   `external_account` credential file whose `credential_source.file` is it;
   for Entra, the token as the client assertion.

What it is and is not:

- A **workload-federation issuer**, not a sign-in provider: discovery
  publishes what federation reads (issuer, JWKS, RS256, public subjects),
  and nothing more.
- The subject and claims come from the platform's own record of the run,
  never from the sandbox. A token is issued only to the agent the identity
  was granted to, only while its driver checks in, and never after that
  agent's work in the run stops or ends.
- Stopping the agent stops renewal; it cannot recall a token already issued,
  which expires within ten minutes on its own.
- Within an organization, a project or agent recreated under the same name
  is the same subject: pin your trust policy to the organization at least.
- Who may run or edit an agent that names the identity may use it — as
  with every secret.
- Not on a laptop: only an agent in a sandbox on a platform whose operator set
  `FOLDRUN_OIDC_ISSUER` gets a token.

## How they are kept

Every organization has its own encryption key. Secrets are sealed under it, and
the organization keys are wrapped by one root key the platform holds. A stolen
copy of one organization's secrets file opens nothing without the root key, and
the root key is not in any backup of them: it is kept in a separate store,
away from the database and the files. See
[Security](security) and, for the CLI on your machine, [Running it yourself](self-hosting).

Rotating a secret is setting it again. The next run reads the new value; runs
in flight keep the one they started with.

## Whether a credential still works

The vault knows a secret's name, its scope and its shape. Whether the thing
on the other end still accepts it is a different question, and until it is
answered a dead key, an untouched key and a working key all render the same
way.

Two facts are recorded, at the places that already know them and nowhere
else. The egress proxy sees every http tool call and every model call,
because filling the credential is its job; notifications and the provider
check report their own. Nothing is instrumented for this.

| shown | means |
|---|---|
| accepted by *host* on *date* | the far end took it, that recently |
| refused by *host* on *date* | 401, 402 or 403 — the credential itself was rejected, with the date it last worked |
| *host* failed | a 5xx at their end, which says nothing about the key |
| not used yet | nothing has tried it, which is not the same as working |

Only 401, 402 and 403 count against a key. A provider failing at its own end
is not a reason to rotate anything, and counting it would send people to fix
the wrong thing.

A secret materialised into a sandbox reports nothing: the call happens inside
the pod, where the platform cannot see the answer. The page says so rather
than guessing.

Rotating or deleting a secret forgets what the old one did. A fresh key
showing its predecessor's refusals is the moment someone stops believing the
indicator.
