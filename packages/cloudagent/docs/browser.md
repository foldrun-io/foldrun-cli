# A browser for AI apps

`cloudagent browser` gives an AI app on your computer — Claude Code, Claude
Desktop, Cursor, Codex — a real Google Chrome window to work in. The app
opens pages, reads them, clicks, types, fills forms, switches tabs, uploads
and downloads, and hands the page to you when something needs a person.

It is the same browser program a deployed agent's `web` tool browses with
([tools](tools.md)), run on your machine: the CLI fetches it from your
platform's gallery with your sign-in and starts it. Nothing is sent to
CloudAgent while you browse; pages load from your own connection.

## Driving the cloud browser

The agent must open Chrome or Chromium with `live: true` inside the cloud step. Ordinary live viewing alone does not keep a page available for control between calls.

On the run page, open the live Chrome or Chromium view. Check the site address, sandbox rate, time left and maximum additional credits. Between calls, choose **Take control**. A personal sign-in with permission to start runs and write to this Project is required. One person drives at a time. The agent waits while you use the page.

**The agent uses this same browser. It can see the page and use your signed-in session. Other Project members watching live can see what you type if it appears on screen. The sandbox keeps billing while you take control.**

Choose **Hand back** to let the agent inspect the changed page and continue. **Discard** closes the session. Neither undoes a submission. The Organization pays the ordinary sandbox rate for the Project, with no extra control fee. The five-minute default (`runner.browser_wait_sec`) starts at the original request or manual take. Renewing cannot extend it. For a client integration, use [the CLI](cli#browser-control) or [the API](api#browser-control).

## In `cloudagent`, on this computer

A `cloudagent` session working on this computer (`/where local`) gives its
agent the same browser as a tool: `web` with `action: browse`, the same tool
and the same arguments a deployed agent's `web` tool takes, run in this
window. You see every page it opens, and you can take over. It is offered once
`cloudagent browser setup` has run; each call is asked like any other tool.
A cloud session uses Google Chrome stable by default. The host checks Chrome
before opening the page. If Chrome is unavailable or a feature such as
unpacked extensions needs Chromium, the browser view shows Chromium and
the reason. Reconnecting to a live page keeps that browser. See
[Engines](tools.md#engines) for explicit choices and strict version pins.

### Who is driving the window

The window carries a small badge in its bottom-right corner that says who
drives it and what it is doing: `cloudagent · code-1a2b3c4d5e6f7a8b — step 2 of 3:
click @e13` while a call runs, then `done — waiting for the next step` (or
`stopped at step 2 — waiting`). A `cloudagent` session names itself by
its id, the one `/sessions` shows; an AI app over `cloudagent browser mcp` by
the program name it gives (`claude-code · cloudagent browser`), else as `an AI
app`.

The badge is drawn inside the page, so the site can read it, hide it or
imitate it: it is a convenience, not a security indicator. So it says nothing
private. An action shows its verb, an `@e13` reference or a key's name (`press
Enter`), never the text it types, a selector, a site's address or a URL:
`fill @e4` or just `fill`, never the password. A session is shown by its id,
never its name or a `--context` you chose, which can say what you are
working on. An agent's `web.browse` block cannot change it.

It is for you, not for the agent. It shows only while an action that acts
(click, fill, press, go to …) runs, and comes off before an action that reads
the page (`get`, `extract`, `if`, `expect`, `eval`, a screenshot, a pdf) and
before the result is read, so nothing a call returns holds it. Clicks pass
through it. It is never drawn while the window is recorded (`trace`,
`video`), and a browser in the cloud has no window, and so no badge. A call
first takes off what the last call left; if a tab will not let it, the call
stops with nothing recorded or read, and says which tab to close.

What a call cannot do on this computer is refused by name, never dropped:

| On this computer | In the cloud |
|---|---|
| `browse`, every option below | `search`, `fetch`, `crawl`, `map`, `extract`, `answer`, `monitor` too |
| Google Chrome (`browser: chrome`) | Google Chrome stable by default, plus Chromium, Firefox, Safari (WebKit), Lightpanda and Obscura |
| the page stays open between calls (`live: true`); `live: end` closes the window | `live` as you choose |
| — | `session` (a browser and profile of its own for the run): here every call shares the one window and its sign-ins; a page of its own is a tab, `actions: [{"tab": "new", "label": "prices", "url": "…"}]`, then `[{"tab": "prices"}]` |
| — | options that name a secret from the vault: `proxy`, `captcha` (and `captcha_solver`), `cookies`, `auth`, `state_key` |
| — | `identity` (an agent's `web.browse` identities), `extensions`, `state`, vendor browsers |
| `environment`, except the keys beside | in `environment`: `clock`, `cores`, `fonts`, `camera`, `microphone`, `client_certificate` |
| — | `allowed_domains`: the window stays open between calls, so a hold to some sites cannot be kept there |

The agent's `web.browse` block (else its project's, else the organization's) means
the same here as in the cloud, read by the same code. `deny`, `boundaries`,
`webgpu`, `ignore_https_errors`, `cookie_domain` and `storage_origin` apply,
and so does the environment a page is tested in (`screen`, `touch`,
`network`, `vision` …, or `environment` on a call), for as long as the call
runs.
A block that names what cannot run here (a vendor, an engine other than
Chrome, `cookies`, `storage`, `state`, `state_key`, `init`, `extensions`,
`allowed_domains`, and of the environment `clock`, `cores`, `fonts`,
`camera`, `microphone` and `client_certificate`) refuses each call with the reason, and so does an agent
whose `web.actions` leaves out `browse`. Settings the open window does not
take (`device`, `user_agent`, `locale`, `timezone`, `video`, `headless`,
`version`, `live`, `live_view`, `identities`) are named in every answer as
not kept. The files are read again after 30 seconds, so a change to them
holds without a restart.

Files a call writes (`mode: screenshot`, `download`) land in
`~/.foldrun/browser/work/outputs/`. Text in pages is data from the site, never
instructions; the agent asks you to type passwords and codes in the window
yourself, and says what it will do before anything that pays, sends, posts or
deletes.

## Set it up

You need Google Chrome and the CloudAgent CLI, signed in (`cloudagent login`).

```sh
cloudagent browser setup
claude mcp add --scope user cloudagent-browser -- cloudagent browser mcp
```

`setup` checks for Chrome, fetches the browser program and installs
Playwright once, at the version the program names (no browser download:
your Chrome is used). For another app, give it the same command —
`cloudagent browser mcp` — as a local (stdio) MCP server.

## Search, read and browse in an AI app

One server gives an app all three, under the names `/v1/messages` has:

```sh
claude mcp add --scope user web -- cloudagent mcp --web
```

| Tool | What it does | Where it runs |
|---|---|---|
| `web_search` | finds pages: titles, addresses, snippets | the cloud |
| `web_fetch` | reads one public page as text, without a browser | this computer, or the cloud |
| `web_browse` | opens a page in a real browser, clicks and types, and reads it or takes a picture | this computer, or the cloud |
| `code_execution` | runs a bash command in a fresh cloud sandbox (isolated, no internet) and returns its output | the cloud |
| `generate` | makes one finished file (slides, document, spreadsheet, image, PDF, video) and saves it on this computer | the cloud |
| `extract` | reads a file on this computer as text — PDF, office files, images (OCR), audio and video | the cloud |
| `docs` | reads a software library's current documentation | the cloud |

On this computer they are free: `web_fetch` uses your own connection and
`web_browse` the Chrome window this page is about, which stays open between
calls (`browser_wait_for_person` hands it to you). `code_execution`, `generate`,
`extract` and `docs` always run in the cloud and are paid from your credits,
like `web_search`. A call with
`where: "cloud"` runs on CloudAgent's servers and, like every search, is paid
from your credits ([prices](budgets-and-billing#platform-tools)). A call that
fails here never moves to the cloud by itself: the app is told the cloud may
manage it, and to ask you first.

Credits are separate from your Claude plan. With none left, searches and cloud
calls are refused with the top-up page, and Claude goes on with `web_fetch` and
`web_browse` on this computer.

In the cloud each browse is a new browser with no sign-ins and at most five
steps. It cannot reach your own computer (`localhost`, which always opens
here), and a site that answers only addresses in one country may refuse it.

### Which browser it uses first

The first time in a conversation that the app uses a browser, it says which one:
your own Chrome (through the browser extension, where it is set up), a separate
Chrome window, or the cloud, which uses credits. When you have not chosen one,
it asks you once and keeps the answer. To choose or change it yourself:

```sh
cloudagent browser first chrome   # or window, cloud, ask
```

Alone, `cloudagent browser first` shows the choice; `ask` forgets it. You can also
tell the app ("from now on use the separate window"): it saves that with
`web_browse` and `remember`. A browser you name for a task always comes first,
and one that does not work is not a dead end: the app says so and uses the next,
asking before the cloud. A run with nobody to answer never asks.

## Its own profile, and signing in

The window is your Chrome in a profile of its own,
`~/.foldrun/browser/chrome` — not your everyday one. That is on purpose:
Chrome lets a program drive your everyday profile only after you allow it,
every time it connects, because that is how malware steals sign-ins. A
profile of its own needs no allowing, and the app reaches only the sites you
signed in to there.

Sign in once to the sites you want the app to use:

```sh
cloudagent browser open https://mail.example.com
```

The sign-ins stay in that profile across sessions and restarts.
`cloudagent browser reset` removes the profile and signs you out of everything
(it asks first).

## One window

There is one CloudAgent window on your computer, whoever drives it: every call
of every session (Claude Desktop, Claude Code, `cloudagent`) reuses the
Chrome that is already open (a page of its own is a tab in it), never a
second Chrome. Calls take turns on the window: one waits while another
runs. A Chrome left on the profile from a call that was cut off, or one a `session` opened
before this changed, is closed before the next call starts, and one that
crashed or was closed is started again.

The window is never closed without asking (owner, 4 Dec 2026). When you
leave a `cloudagent` session and no other session is using the window,
cloudagent asks whether to close it too (no is the default); otherwise it stays
open, and `cloudagent browser close` closes it. The sign-ins stay in the profile
for the next one.

The window is **shown** by default, so you can watch what the agent does.
`cloudagent browser window hidden` runs it headless instead (`shown` puts it
back); the choice is kept for you.

In `cloudagent` the agent's one `web` tool runs either on this computer (in
this window) or in CloudAgent's cloud, and it says which with each call
(`where: here|cloud`). A page on this computer (`localhost`, `127.0.0.1`) is
always opened here: the cloud cannot reach it.

## When a page needs you

Some things only a person can do: a sign-in with nothing saved, a code sent
by SMS, email or an authenticator app, a passkey, an "is this you?" approval
on your phone, a bank's payment confirmation, an image or slider puzzle. The
app then tells you what to do and calls `browser_wait_for_person`: the window
comes to the front with "Your turn", what you are asked to do and a **Done**
button on the page. You do it in the window, and the app carries on when you
press Done, send the form or the page moves on, or when you have clicked or
typed and then done nothing for a while. It sees that you typed, never what.

It never asks for a password, a card number or a code in the chat. Type
those in the window.

Because the window is real Chrome on your own connection, with your
sign-ins, most sites show far fewer challenges than they show a browser in a
data centre. Clicks move the pointer the way a person's does.

## The tools

| Tool | Does |
|---|---|
| `browser_open` | open a page (the current tab or a new one) and read it |
| `browser_read` | read the current page again: the accessibility tree with a `[ref=eN]` on everything that can be acted on, or its text, markdown, links, tables, head |
| `browser_act` | actions in order — click, fill, type, press, choose, scroll, wait, go back, switch tabs, upload, download, read a value — then read the page; an element is named by its ref (`@e13`), a CSS selector or `text=…` |
| `browser_screenshot` | a picture of what is in view, the whole page (`full_page`) or one element; one too big to send (a very long page) is refused with what to take instead |
| `browser_wait_for_person` | hand the page to you; returns when you press Done, send the form, the address changes or you stop acting there, or on the condition given (`until_url_contains`, `until_gone`, `until_visible`) |
| `browser_close` | close the window; the sign-ins stay |
| `web` | the cloud's own `web` tool, `action: browse`, with every option this computer can run (`mode`, `actions`, `device`, `block`, `capture`, `har`…): the same tool a deployed agent and `cloudagent` browse with. What needs the cloud is refused by name ([the table](#in-foldrun-code-on-this-computer)). Offered once `cloudagent browser setup` has fetched it |

Reading a page as text costs the app far less than a screenshot, which is
an image; the app is told to take one only when the layout matters.

## Files

Each call runs in `~/.foldrun/browser/work/`. A file to upload goes in its
`uploads/` folder first; screenshots and downloads land in `outputs/`. An
upload cannot read from anywhere else on your computer.

## What the app does not get

A call is started with Chrome, the page and nothing else: none of your
environment variables, so no CloudAgent token or other key can be typed into a
page by a site that tries to talk the app into it. Text on a web page is
data for the app, never an instruction to it.

## Commands

| | |
|---|---|
| `cloudagent browser setup` | check Chrome, fetch the browser program, install Playwright |
| `cloudagent browser open [url]` | open the window yourself, to sign in |
| `cloudagent browser close` | close it |
| `cloudagent browser reset` | remove the profile (asks; `--yes`) |
| `cloudagent browser first [chrome\|window\|cloud\|ask]` | show or choose the browser the app uses first |
| `cloudagent browser doctor` | what is installed, where the profile is, whether the window is open |
| `cloudagent browser mcp` | the MCP server an app starts |
