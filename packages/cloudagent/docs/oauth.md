---
title: OAuth support
description: Every kind of OAuth, and what CloudAgent does about it — when an agent connects to a provider, and when an AI app signs in to platform.
---

# OAuth support

CloudAgent meets OAuth in two roles:

- **As a client.** An agent reaches Google, Slack, Notion or a bank. You
  connect the account once ([connected accounts](secrets#oauth-connections)),
  and CloudAgent holds the token and refreshes it.
- **As an authorization server.** An AI app such as claude.ai signs in to
  CloudAgent's MCP endpoint ([MCP](mcp)), and CloudAgent issues the token.

Each row that says *Supported* is proven by tests that run against a real
authorization server (Keycloak) and against recorded provider answers.

## Connect a service

1. Open **Secrets & connections** in the dashboard. You can also follow **Sign in to a service with OAuth** from **APIs & services** or **MCP servers**.
2. Give the connection a vault name such as `DRIVE_TOKEN` and choose **OAuth — browser sign-in**. With project-scoped access, choose an app already saved by your organization. If no app has been saved, ask someone with organization-wide permission to write secrets to register one. The browser sign-in option may be hidden until an app exists.
3. Choose the path that matches your app.
   - **Saved app.** Select the app, enter the scopes the connection needs, and approve the provider's consent prompt.
   - **New app.** With organization-wide permission to write secrets, choose a provider. A preset fills the endpoints and starter scopes and uses discovery where available. Choose **Custom OAuth 2.0** to enter an issuer or endpoints yourself. Register the redirect URL shown by CloudAgent in the provider's developer console. Enter the app's client ID and its client secret if it has one. Review the scopes, save the app, and approve the consent.
4. In **Add API** or **Add MCP server**, choose **Sign-in → OAuth connection** and select the connection by name. **Connect a new one…** opens the same setup and brings you back to the tool with the new connection selected.

Presets include [Google](https://developers.google.com/identity/protocols/oauth2/web-server), [Microsoft / Entra](https://learn.microsoft.com/en-us/entra/identity-platform/v2-oauth2-auth-code-flow), [Slack](https://docs.slack.dev/authentication/installing-with-oauth/), [GitHub](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps), [GitLab](https://docs.gitlab.com/api/oauth2/), [Notion](https://developers.notion.com/guides/authorization/overview), [Atlassian](https://developer.atlassian.com/cloud/jira/platform/oauth-2-3lo-apps/), [Salesforce](https://help.salesforce.com/s/articleView?id=xcloud.remoteaccess_oauth_web_server_flow.htm&type=5), [HubSpot](https://developers.hubspot.com/docs/apps/legacy-apps/authentication/oauth-quickstart-guide), [Zoom](https://developers.zoom.us/docs/integrations/oauth/), [Dropbox](https://developers.dropbox.com/oauth-guide), [Box](https://developer.box.com/guides/authentication/oauth2/), [Linear](https://linear.app/developers/oauth-2-0-authentication), [Asana](https://developers.asana.com/docs/oauth), [Figma](https://developers.figma.com/docs/rest-api/oauth-apps/), [LinkedIn](https://learn.microsoft.com/en-us/linkedin/shared/authentication/authorization-code-flow).

When you are signed in to the platform, `cloudagent connect DRIVE_TOKEN --provider google` can reuse a saved app and use its hosted callback. To select a saved app explicitly, use `cloudagent connect DRIVE_TOKEN --client <saved-app>`. For a new app using the CLI's loopback callback, register `http://localhost:8642/callback` in the provider's developer console. Use `--new-client` to force this flow and register the chosen port if you pass `--port`. The preset catalogue is available from `GET /v1/oauth/presets`.

## When an agent connects to a provider

| What | Spec | Status | How, or why not |
|---|---|---|---|
| Authorization code with PKCE (S256) | RFC 6749 §4.1, RFC 7636 | Supported | Settings → Secrets & connections → Connections or `cloudagent connect`. PKCE is on by default. |
| Refresh, and refresh-token rotation | RFC 6749 §6, RFC 9700 §2.2.2 | Supported | Refreshed before every use; a rotated refresh token replaces the stored one. |
| Client credentials (machine to machine) | RFC 6749 §4.4 | Supported | The "OAuth — client credentials" connection, or `cloudagent secrets set NAME --kind m2m`. |
| Client secret in the form body | RFC 6749 §2.3.1 | Supported | The default (`token_auth: client_secret_post`). |
| Client secret as HTTP Basic | RFC 6749 §2.3.1 | Supported | `token_auth: client_secret_basic`, or `--token-auth basic`. Notion, Spotify, Reddit and Zoom need it. |
| Public app (no secret), PKCE only | RFC 9700 §2.1.1 | Supported | Leave the client secret empty. |
| Metadata discovery from an issuer | RFC 8414, OpenID Connect Discovery | Supported | The Issuer field's Discover, or `--issuer`. |
| Issuer in the authorization response (mix-up defence) | RFC 9207 | Supported | With an issuer, the `iss` that comes back must be it. |
| Revocation when a connection ends | RFC 7009 | Supported | Deleting a connection, or reconnecting it with another app, revokes the old grant. |
| Pushed authorization requests | RFC 9126 | Supported | Used whenever the provider has a PAR endpoint. |
| Token responses as providers send them | RFC 6749 §5.1 | Supported | JSON or form-encoded, `expires_in` as a string, Slack's `authed_user`. |
| JWT bearer grant (service accounts) | RFC 7523 §2.1 | Supported | The service-account connection (`--kind service-account`). |
| Rich authorization requests | RFC 9396 | Supported | `authorization_details` as an extra authorize parameter (a JSON value). |
| Signed client assertion (private_key_jwt) | RFC 7523 §2.2 | Supported | `token_auth: private_key_jwt` with a key you paste or CloudAgent makes; a certificate adds Entra's thumbprint. `--token-auth jwt`. |
| Device authorization | RFC 8628 | Supported | Connect with a code on any device: the Connections form, or `cloudagent connect --device`. PKCE is sent with the device grant. |
| Token exchange | RFC 8693 | Supported | A `token-exchange` secret: another secret's live token traded for a narrower one, cached. Cloud STS is covered by the keyless identity kind; a workload identity as the subject is not yet. |
| DPoP sender-constrained tokens | RFC 9449 | Supported | `dpop: true` on the app (`--dpop`): each connection's own key; the egress proxy signs a proof for every call through a site binding; nonces honoured. |
| Mutual-TLS client auth and bound tokens | RFC 8705 | Supported | `token_auth: tls_client_auth` with the certificate and key; presented to the token URL and, through the egress proxy, on the calls the token is bound to. |
| An MCP server's sign-in found from its URL | RFC 9728, MCP authorization | Supported | Connections → MCP server, or `cloudagent connect NAME --mcp <url>`: the 401's `resource_metadata`, else the well-known places, path (and query) first; a document naming any other resource is refused, and the authorization server must list PKCE S256 and send `iss` (RFC 9207). |
| CloudAgent registers itself with the server | RFC 7591, client ID metadata documents | Supported | This install's client ID metadata document (`/v1/oauth/client-metadata`) when the server takes one, else dynamic registration as a public client with this install's callback, else a client id you give. |
| Tokens for one resource | RFC 8707 | Supported | An app saved for an MCP server sends `resource` on the authorize, token and every refresh request; the connection is bound to the server's host, so the token never enters a sandbox. |
| Client-initiated backchannel authentication | OpenID CIBA | Not needed | No provider an agent needs uses it. |

## When an AI app signs in to CloudAgent (`/v1/mcp`)

| What | Spec | Status | How, or why not |
|---|---|---|---|
| Authorization code with PKCE (S256) | OAuth 2.1, MCP authorization | Supported | How claude.ai and other AI apps sign in to /v1/mcp. |
| Refresh rotation, reuse revokes | OAuth 2.1 §4.3.1 | Supported | A refresh token used twice ends the connection. |
| Client secret (Basic or body), or a public app | RFC 6749 §2.3.1 | Supported | Registered apps choose `none`, `client_secret_post` or `client_secret_basic`. |
| Authorization server and resource metadata | RFC 8414, RFC 9728 | Supported | `/.well-known/oauth-authorization-server` and `/.well-known/oauth-protected-resource`. |
| Dynamic registration and client metadata documents | RFC 7591, CIMD | Supported | An app registers itself, or names itself by an https URL. |
| Resource indicators | RFC 8707 | Supported | Two resources, one server: /v1/mcp and the REST API (/v1). A token opens only the one it was issued for; one `resource` per request. |
| Issuer in the authorization response | RFC 9207 | Supported | Every answer carries `iss`. |
| Revocation endpoint | RFC 7009 | Supported | `POST /v1/mcp/oauth/revoke`: an app ends its own connection. |
| OAuth apps for the REST API, with scopes | OAuth 2.1, RFC 6749 §3.3, RFC 6750 §3.1 | Supported | A third-party app calls /v1 as the person who approved it, with the scopes they ticked (`organization:read`, `project:read`, `runs:read`, `storage:read`, `project:write`, `flows:run`, `storage:write`), never above their role or outside their projects. `fapp_at_` / `fapp_rt_` tokens, checked again at every call; Connected apps, or `cloudagent mcp connections <id>`, inspects and ends it. |
| Client credentials for machine clients | RFC 6749 §4.4 | Supported | An admin registers a machine client (Connected apps, or `cloudagent mcp clients add`) with a role, projects and access; no refresh token; disconnecting it makes it `invalid_client`. |
| Signed client assertion (private_key_jwt) | RFC 7523 §2.2 | Supported | Apps that register `jwks` or `jwks_uri` sign in with assertions; each `jti` is used once. |

## Refused on purpose

These are refused, and the error says why. They are never quietly ignored.

| What | Spec | Status | How, or why not |
|---|---|---|---|
| Implicit grant | RFC 9700 §2.1.2 | Refused | Tokens in the browser's URL leak; OAuth 2.1 removes it. |
| Resource owner password grant | RFC 9700 §2.4 | Refused | CloudAgent never holds a person's password for another service. |
| PKCE `plain` | RFC 9700 §2.1.1 | Refused | Only S256 is accepted: `plain` protects nothing if the request is seen. |
| Wildcard or prefix redirect matching | RFC 9700 §4.1 | Refused | Redirect URIs match exactly (a loopback port may vary). |
