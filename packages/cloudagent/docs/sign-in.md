# Signing in apps

The CLI and Claude Desktop can sign in with browser approval or use an
API key you've already created. Browser approval also issues an API key,
listed on the **API keys** page where you can revoke it.

| App | Browser approval | Existing API key |
|---|---|---|
| CLI | Run `cloudagent login`. Its key is labelled `cli · <machine>` and lasts 90 days. The CLI renews it while in use. | Run `cloudagent login --token <key>`. Create a key on the **API keys** page or with `cloudagent keys create <label>`. |
| Claude Desktop | Choose **Interactive sign-in**. Its key is labelled `Claude Desktop` and lasts 30 days. | Choose **Static API key** and paste a key from `cloudagent keys create <label> --model-access --role viewer --to <project>`. This key also grants read access to the selected Project on the platform. |

A key issued by sign-in carries your role and Project access. An
Organization owner's key has the admin role. The approval page shows
whether the key can also call models through the gateway.

## The CLI

The CLI uses the OAuth authorization code flow with PKCE. After you approve,
the browser normally returns the code to the CLI on the same computer.
Only the CLI process that started the request has the verifier needed to
exchange the code for an API key. For browser approval, time limits and
SSH, see [CLI sign-in](cli#signing-in).

## Claude Desktop

Open **Developer → Configure Third-Party Inference…**, choose
**Gateway**, and set **Gateway base URL** to `https://api.cloudagent.ir`.

For a key you created with the scoped command above, choose **Static API key**
under **Credential kind**, paste the key, and apply the changes.

For browser approval, choose **Interactive sign-in** under **Credential kind**.

Claude Desktop uses the OAuth device grant. It shows a code and opens
the dashboard with that code already filled in. [Sign in to the dashboard](dashboard-sign-in)
if asked, check that the code matches, and approve. Claude Desktop
collects its API key automatically. Signing out in Claude Desktop revokes
the key. When the key expires, approve a new sign-in.

Approve only a request you started. If an approved request expires before
the app collects its key, the platform attempts to revoke the key and
retries if revocation fails.

## How an app finds it

The API serves OAuth discovery at `/.well-known/oauth-authorization-server`
(RFC 8414). The sign-in endpoints are on the API address. The CLI uses
`/v1/signin/authorize` and `/v1/signin/token`. Claude Desktop starts at
`/v1/signin/device`, opens the link through `/v1/signin/verify` and polls
`/v1/signin/token`. Apps can revoke an issued key with `/v1/signin/revoke`.
See the [API reference](api).
