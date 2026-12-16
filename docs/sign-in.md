# Signing in apps

There are two ways to sign an app in to foldrun, the same in the CLI and in
Claude Desktop. Both end in an ordinary API key, listed on the **API keys**
page and revocable there like any other.

| | API key | Sign-in |
|---|---|---|
| How | make a key on the API keys page, or with the CLI: `foldrun keys create <label>` for the CLI, `foldrun keys create <label> --gateway` for Claude Desktop (a key that calls the models); paste it in | approve the app in your browser, once |
| CLI | `foldrun login --token <key>` | `foldrun login` |
| Claude Desktop | Credential kind **Static API key** | Credential kind **Interactive sign-in** |
| The key | the one you made; lives as long as you set | made by the sign-in, labelled with the app: `cli · <machine>` or `Claude Desktop` |
| Ends | when you revoke it | when you revoke it, sign out in the app, or it expires (90 days for the CLI, which renews itself while in use; 30 days for Claude Desktop, which then asks for one click again) |

A sign-in's key is at your role (an owner's is an admin's) and your
projects, and it may call foldrun's models on the gateway when you are an
admin of every project.

## The CLI

`foldrun login` opens your browser on the dashboard. You approve, and the
browser hands the sign-in back to the terminal on your own computer: there is
no code to type. It is OAuth's authorization code with PKCE, the way Claude
Code signs in to Claude: the code only ever reaches your own computer, and
only the process that asked can turn it into a key.

On a computer with no browser of its own (a server over SSH), `foldrun login`
prints the address to open anywhere. After you approve, the page shows a code;
paste it into the terminal where it asks.

To use a key you already have instead: `foldrun login --token <key>`.

## Claude Desktop

In Claude Desktop, open **Developer → Configure Third-Party Inference…** and
choose **Gateway**:

- **Gateway base URL**: `https://api.foldrun.io`
- **Credential kind**: **Interactive sign-in** (or **Static API key**, with a
  key in the field below)

With interactive sign-in, Claude Desktop asks you to sign in and opens the
dashboard with its code already filled in. Check that the code matches the one
Claude Desktop shows, then approve. Signing out in Claude Desktop revokes its
key.

Approve only a sign-in you started yourself just now. A sign-in started by
someone else and sent to you as a link would give them a key at your role: if
someone sent you the link, deny it.

## How an app finds it

The API's address answers `/.well-known/oauth-authorization-server`
(RFC 8414) with every endpoint on that same address: `/v1/signin/authorize`,
`/v1/signin/token`, `/v1/signin/device` (the device grant Claude Desktop
uses, RFC 8628) and `/v1/signin/revoke` (RFC 7009). The routes are in the
[API reference](api).
