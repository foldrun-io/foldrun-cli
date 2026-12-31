# cloudagent: the coding agent

`cloudagent` is CloudAgent's coding agent: it works on your code in
this folder, on this computer or in a cloud sandbox, through your CloudAgent
sign-in. Its models are paid from your credits: your plan's first, then your top-ups; it
needs no model key of its own. This page is everything about it: where it
works, cloud jobs, running it from a script, and the session itself. The
rest of the CLI is in the [CLI reference](cli).

## Installing it


`curl -fsSL https://cloudagent.ir/install.sh | sh` (macOS, Linux) or
`irm https://cloudagent.ir/install.ps1 | iex` (Windows PowerShell) installs cloudagent from
https://cloudagent.ir itself, never from npm's registry: the release is one file with
every dependency inside, checked against its sha256 before it is installed,
and cloudagent's daily update comes from the same place. It needs
Node.js 26 or newer. In a script, `CLOUDAGENT_TOKEN` is the API key a command
uses and `CLOUDAGENT_URL` the address, the same as `--token` and `--url`.

## On Windows

- **Git for Windows** ([git-scm.com](https://git-scm.com/download/win)) must be
  installed: the agent's commands run in its Git Bash. If it is somewhere
  unusual, set `CLAUDE_CODE_GIT_BASH_PATH` to its `bash.exe`. WSL's bash is
  never used. What you type yourself after `!` runs in PowerShell.
- **There is no sandbox** for commands on Windows, so a session on this
  computer starts by only reading. `/permissions sandbox off` lets the agent
  change files and run commands, each asked first except the ones that only
  look; `/where cloud` works in a sandbox on the platform; WSL2 has the
  local sandbox.

## Where the agent works

`cloudagent` asks where each new session works, with last time's answer
ticked so Enter keeps it, and the first time in a folder which project:

1. **Where should this session work?** Two answers (`--local` or `--cloud`
   answers ahead):
   - **On this computer**: CloudAgent's own agent works in your folder (below).
     It may also start [cloud jobs](#cloud-jobs-from-this-computer), on
     CloudAgent credits (asked first with `/permissions cloud ask`) — unless cloud jobs are off
     for this folder (`/where local`, or `--local-only`), and then it is
     given no way to send anything of the folder: no cloud job, no messages
     to other sessions. Its model calls leave, paid as below, and so does
     what you send yourself — `/where send <task>`, `/sessions send`, a call to an MCP
     server you said yes to. A project is still asked for: the key and the
     bill belong to one. The answer's line says whether cloud jobs are on.
     A folder remembered by an older CLI as "this computer only" opens
     here with cloud jobs off, and as "with cloud agents" with them on.
   - **In the cloud**: see the next bullet.

   On this computer, either way: CloudAgent's own agent works directly in your
     folder, with Read, Write, Edit, Glob, Grep and Bash (Read shows it a
     screenshot or a design as the image itself), and, while the sandbox is
     on, Symbols: where a name is defined and everywhere it is used, answered
     by a language server — TypeScript and JavaScript (TypeScript 7's own),
     Python (pyright) and Go (gopls, for Go 1.25 or newer). CloudAgent's own
     pinned servers only, never a copy the project ships; the first call for
     a language installs its server once into the project's package cache
     (some seconds; gopls is built, about half a minute), and it runs inside
     the sandbox, so it is asked exactly when a command there would be.
     **A long command output is kept whole** (CLI 51.6 or newer): past
     30,000 characters, everything a command printed is written to a private
     temp folder of the session (yours alone, removed when cloudagent exits, never
     your folder), and the agent is told the exit, where the files are, the
     lines that look like errors with their line numbers, the start and the
     end, so it reads or searches the rest (Read, Grep) instead of running the
     command again. A background job's dropped output points at the same
     files. Up to 50 MB a command and 200 MB for each agent's turn (a sub-agent has its own); where the files could
     not be read back as lines (a line over 2,000 characters, NUL bytes, the
     limit reached), the agent gets the start and the end as before, and is
     told where the files are. A command run outside the sandbox
     (`bash_outside`) and a sub-agent working on its own copy keep the start
     and the end only; between turns a conversation keeps up to 400 MB, the oldest
     turns' output going first. **Your
     sign-in pays:** cloudagent calls models only through your `cloudagent login`,
     paid from your organization's credits.
     No key is made for the computer, asked for, or brought. The sign-in
     stays inside the CLI: the agent's commands never see it, and it is never
     sent to the model. A session keeps the organization it started on, even if
     `cloudagent use` picks another in a second terminal. A sign-in made before
     22 Nov 2026 cannot call models: `cloudagent login` again. Only an admin of
     every project can let a sign-in spend the organization's balance; a member
     who is not one is told so. On a plan the agent
     names a family (`haiku`, `sonnet`, `opus`, from the agent's
     `model:`), each the model the platform's plan serves for it; `fable`,
     a pinned version or an id is named outright. Your credits pay for every
     call.A plan's credits are used first; past its weekly limit or its period, top-ups pay at the standard price, and cloudagent says so once. Your monthly limit and the key’s own
     budget still apply. It reads inside the folder without asking.
     Anything else (a change, a command, anything outside the folder) is
     shown in full first and needs **y** (yes), **a** (always, for this
     session) or **n** (no). **a** covers file changes inside the folder,
     or that exact command, and nothing wider. A command with hidden
     control characters is refused. The commands it runs never see the
     sign-in. The folder's `CLAUDE.md` is read as notes. Its conversation
     is kept on this computer, so `--continue` goes on with it, and Ctrl-C
     stops a turn. The line after each turn names your CloudAgent plan. When
     the conversation nears the model's context window, its older part is
     summarised so the session goes on: the newest part stays word for
     word, and the summary keeps the goal, what is done and what is next,
     and the files read and changed. The session says so in one line, and
     the summary is a model call like any other. If the model says the
     conversation is too long before that, it is summarised then and the
     turn is asked again, once.
   - **In the cloud**: the agent works on a copy of the folder in a
     sandbox on the platform, on your CloudAgent credits, and you apply the
     patch it hands back. See [Coding in a sandbox](#coding-in-a-sandbox).
2. **Which project?** One of yours, or **+ New project**, named after the
   folder. The project holds the agent (`coder`) and its model (`/model`).

`--local` or `--cloud` (and `--to <project>`) answer the questions ahead
of time and change what the folder remembers. `--continue` goes on where its
conversation was, without asking. `exit`, `quit`, `exit` or `/quit` (or
Ctrl-D) leaves the session. A script (`--task`) runs in
the cloud. In a folder that works on this computer it needs `--cloud`, and
that one turn leaves the folder's choice as it was.

```sh
cloudagent              # asks where this session works (and, the first time, which project)
cloudagent --local      # on this computer, in your folder
cloudagent --cloud      # in a sandbox on the platform
```

### Cloud jobs, from this computer

On this computer, with cloud jobs on (`/where local+cloud`, the default), the
agent can start **cloud jobs** with its one cloud tool, `cloud_jobs`. You
start the same kind of job yourself with `/where send <task>`. Examples are a
refactor across many files, a dependency upgrade, a slow test suite to run
and fix, or two approaches to compare. Your code stays on your computer,
and the agent keeps working in your folder. Only the jobs run in the cloud,
on CloudAgent credits.

One call starts **several jobs side by side**: the agent puts each task in
the call's list (up to 16 a call, a guard against a model that loops; another
call starts more). How many run at once is the platform's: the organization's
compute pool. A job past it waits for room and starts in turn — it is not
refused. The call tells the agent what the organization holds now (from
`GET /v1/organization/usage/compute`, what `cloudagent usage compute` shows). When
you ask for work in parallel, for many agents, or to see how the cloud acts
under load, the agent splits the work into independent tasks and starts them
in one call.

**The call answers at once** with each job's run id, and the turn goes on:
the agent keeps working, and what you type with Enter still reaches it
between its tool calls. Each job's result comes to the agent as it finishes,
summary first (a line per job: its status, cost and what became of its
changes; then each report, cut short when many come together —
`cloudagent report <run-id> --to <project>` has all of it). Before it ends its
reply the agent collects the rest (`cloud_jobs` with `wait: true`). Jobs
still running when the reply ends are waited for under the working line, and
their results go with your next message. Each job has its own row under the
working line while it runs (`/theme jobs off` hides command rows; agent rows always show).

**When this computer's memory is full.** With cloud jobs on, a sub-agent the
agent would start here runs in the cloud instead, on a copy of the folder,
once this computer's memory is 80% used or more (the "Memory Used" figure
Activity Monitor shows; on Linux, `MemAvailable`). A line says so when it
happens, and the agent gets the answer as from a sub-agent here.
`CLOUDAGENT_CLOUD_AT_MEMORY=90` moves the line; `0` turns it off. With
**This computer only**, nothing ever goes to the cloud.


**cloudagent's mark** (FOL-415). What cloudagent writes for git and GitHub on this
computer (its turns and sub-agents) and in the cloud carries its name, as
other coding agents carry theirs. In the cloud the instruction is in the
project's `agents/coder/agent.md`, which cloudagent writes: a coder still
exactly as an earlier cloudagent wrote it is brought up to date at the
next turn, and one you edited is left as it is (take the lines out of the
file to leave the mark off there). A commit message it writes ends
with a `Co-Authored-By: CloudAgent` trailer, and a pull request or issue body
ends with cloudagent's logo and a "Generated with CloudAgent" line. An exported
conversation (`/export`) ends with the logo and an "Exported from CloudAgent"
line. Requests carry cloudagent's own User-Agent, and MCP servers see the
client `cloudagent`. `/status
attribution off` turns the commit, pull-request, issue and export marks off
for you in every folder, from the next turn; `on` puts them back. The
User-Agent and the MCP client name always say cloudagent. No mark names another
product.

**Starting is not asked** by default (owner, 26 Nov 2026). `/permissions
cloud ask` makes every call ask first, one question for the whole call: how
many jobs, where they run, each task, and the credits — a guess from what
this session's earlier cloud jobs cost, or that it is known only as they run.
**y** starts them, **n** starts nothing, **a** allows cloud jobs for the rest
of the session. `/permissions cloud bypass` goes back to unasked; the choice
is kept for you, every session (`code-prefs.json`). Under `/permissions strict`,
and while a server the agent left running outside the sandbox lives, starting
is asked whatever the choice. Unasked, the call still shows what it sends
(how many jobs, where, each task) before it starts, and it makes nothing on
the platform: the project and its agent must be there already (the start
question, or `/where cloud`, offers to make them; an asked call may too).

A job **with the folder** (the default) is what follows. A job **without
the folder** (`folder: false`) runs as one of the project's agents (one
agent for every task of the call), with that agent's own tools — the web,
its MCP servers and APIs. Only the tasks are sent, no file of the folder;
each answer comes back to the agent here; what it made in the sandbox stays
there. That is the cloud as compute for a local session.

1. **The folder goes once, as a snapshot.** It is what git would commit,
   checked for secrets, as a cloud turn sends it, and shown before it goes
   (see below — files the cloud has not had before are asked about once).
   Every job of the call starts on it at the same time, a run of the
   project's agent (`coder`) each. Each run works in its own sandbox and its
   own conversation. It sees the folder, not your conversation, so the agent
   writes each task to stand alone.
2. **Each one's changes are asked about** before they go into the folder,
   as each job finishes. The question shows git's own stat of the exact
   patch, after `git apply --check`; **d** shows the whole diff, and **y**
   applies it. **f** takes it file by file (see `/undo` below).
   **a** allows cloud jobs' changes for the rest of the session. A yes
   to the agent's own edits does not cover them. A patch that no longer
   applies (another job's patch, or a change since, touched the same
   lines) is kept in a file, not forced, and the agent is told where.
3. **The agent hears what happened:** each job's report, its cost
   and run id, and whether its changes went in. It reads changed files
   again before it edits them. `/diff` and `/undo` cover applied patches.

**Which repository a job gets** (FOL-351, FOL-566). In a folder that is a
git repository, a job gets a copy of it. In a folder that holds several
(`~/work/app/`, `~/work/lib/`), the agent names the one with `path`
(relative to the folder), for the whole call or for each task on its own
(`{ task, path }`), so one call can send one job to `app` and another to
`lib`: each gets a copy of its own repository, and its changes come back
into it. A job that needs other repositories beside its own (its tests
import a sibling by relative path) names them with `with` (on the call or
on a task): its copy then holds each repository side by side under its
path in the folder (`app/`, `lib/`), as on your computer, and the job is
told which one is its own. Its one patch comes back as one patch for each
repository: every part is checked with `git apply --check` against its
repository before any is asked about (one that does not apply keeps them
all out), then each is asked about and put in on its own, and `/undo`
takes back one repository's part at a time, naming it. A change outside
every repository, or a patch that cannot be cut cleanly, is kept whole in
a file and nothing is put in. Each copy is shown and agreed to before any
of them leaves. The repositories must be inside the folder you started in
(never `..` or a link out), not one inside another, with paths of letters,
digits, `.`, `_`, `-` and `/`; the folder itself, when it is a repository,
cannot take others beside it. For a detached job, `cloudagent report <run>
patch --apply --dir <folder>` splits the patch the same way, by what this
computer sent (kept in CloudAgent's state folder for 30 days), and only into
that folder.

Ctrl-C tells every cloud run of the turn to stop, and nothing more is applied; so does a turn that fails. A stop
the platform does not confirm is named with its run id, and so is a start
whose answer never arrived. `cloudagent runs --to <project>` shows what is
still going, and `cloudagent report <run-id> --to <project>` shows any run agent
by agent.

## Coding in a sandbox

`cloudagent --cloud` is a coding session where the agent never runs on your
computer. You type in the terminal; the work happens in a sandbox on the
platform (its own pod, under gVisor where the install runs it), and only a
patch comes back.

```sh
cd my-app                      # a git folder
cloudagent --to dev-desk       # each message: send, run, review, apply
```

Each message is one turn:

1. **The folder goes as a snapshot** — what git would commit, as it is on
   disk now, links left out, refused if any file holds a secret (checked
   here and again on the platform). A folder that has not changed since the
   last turn is not stored twice.
   Before it leaves, you see what goes: where to, how many files and bytes,
   the paths (one per line; past 20, each top folder with its count), files
   git does not track yet, files named like secrets, binary files the scan
   could not read, and what was left out — and `send it?` asks (y / n / d
   for every path; keys pressed before it asks do not answer it). No sends
   nothing. A yes covers those paths for the session: you are asked again
   only when the folder holds a new one, or one that has left git or can no
   longer be scanned. What is sent is the archive the preview was built from, so a
   file changed after you answer cannot change it. With `--yes`, or no
   terminal to ask, the preview is printed and the folder goes.
2. **The agent runs on it** in its own sandbox, as an ordinary run: on the
   run page of whatever install you are signed in to, self-hosted included,
   with its cost and every tool call. The turns of a session share a
   [conversation](runs#conversations), so it reads what it did before.
3. **The patch comes back** — made by the platform, not the agent, against
   a fresh copy of what was sent. What tools leave behind when the agent
   runs them (`__pycache__/`, `*.pyc`, `.pytest_cache/`, `.mypy_cache/`,
   `.ruff_cache/`, `node_modules/`, `.venv/`) is left out even when your
   `.gitignore` does not say so; files you already track there still count. `git apply --check` first; git's stat; then
   you say yes. A folder you edited meanwhile so the patch no longer fits is
   refused whole, never half-applied, and the patch is kept for you.

The agent is a file like any other, `agents/coder/agent.md` — added on first
use after a yes, or yours with `--agent <name>`. A `--to` project that does
not exist yet is made after the same one yes, blank with that agent in it. So everything that governs
it is frontmatter: `tools:`, `model:`, `effort:` and `compute:`
for the sandbox, `runtime:` for what the project needs installed, `hooks:`
at every tool call, `limits:`, `network:`, `budget:`. Edit it, deploy, and
the next turn runs the new one.

### From a script, CI or another agent

`-p "<task>"` (the short form of `--task`) runs one turn and exits, asking
nothing. Flags may come between `-p` and the task (`-p --yes --local "<task>"`):
a word after `-p` that starts with `-` is a flag, and the task is the word that
is not a folder. A long or many-line task is never read as the folder. It runs
where the flag says:

- `--cloud -p` (and a folder that works in the cloud): a copy of the folder
  goes to the cloud. `--yes` applies the patch; without it the patch is kept
  and its path is said.
- `--local -p` / `--local-only -p`: on this computer, in the sandbox. Nobody
  is there to answer a question, so file changes inside the folder and
  commands in the sandbox (which can change files too) run only with `--yes`;
  without it only commands that look (`ls`, `git status`) run, nothing is
  changed and the agent says what it would change. `--yes` covers a sub-agent
  that changes files in the same way: inside the folder, and in the sandbox. Anything that would be asked
  at a terminal (a command outside the sandbox, an MCP server, a cloud job) is
  refused and the agent is told why. It runs on your sign-in (`cloudagent
  login`), like every cloudagent turn. A folder that works on this computer must say `--local` or
  `--cloud` for a script's turn.

```sh
cloudagent -p "fix the failing test" --output-format json --yes
```

- `--output-format text` (the default) prints what a person reads.
- `--output-format json` prints one object when the turn ends:
  `{"type":"result","schema":1,"status":"completed","is_error":false,"result":"…","session_id":"code-…","run_id":"…","cost_usd":0.02,"applied":true,"where":"cloud"}`.
  `where` is `cloud` or `local`; `applied` says whether files in the folder
  changed (on this computer: what git sees against the last commit, before
  and after the turn, leaving out the files this command's own output goes
  to; outside git, the files the agent wrote, and any command it ran).
  Ctrl-C ends the turn as `cancelled`, exit 130.
- `--output-format stream-json` prints one JSON object per line as the turn
  goes: `system` (subtype `init`, with the session id), `message` (the
  agent's words), `tool_call` and `tool_result` (with `call`, `tool`,
  `input` / `output`, `ms`), `error`, then `result`. A sub-agent's lines
  carry `"subagent": true`. A turn on this computer gives the same lines,
  its sub-agents' included, but a call carries its `tool`, `call` and `ms`
  without `input` or `output` (a cloud run shows those only under
  `capture: full`).
- `--input-format stream-json` reads the turns from stdin, one
  `{"type":"user","text":"…"}` per line, as turns of one session. Each turn
  starts when its line arrives, so a client may wait for a result before it
  sends the next.

With either JSON format stdout holds only JSON; what a person would read
goes to stderr. A failure is a `result` with `"is_error": true` and an
`error`, and a non-zero exit. The shape has a `schema` number, and fields are
only ever added to it. The process exits only after every JSON line is
written.

In CI:

```yaml
- run: curl -fsSL https://cloudagent.ir/install.sh | sh
- run: cloudagent -p "update the changelog for this release" --to my-project --output-format json --yes > turn.json
  env:
    CLOUDAGENT_TOKEN: ${{ secrets.CLOUDAGENT_TOKEN }}
```

### In the session

The header — with the [session box](#in-the-session) on, the same fields side
by side in one wide box of a few rows — names the organization the session runs as (`<profile> · <email> ·
<organization>`, or `--token` / `CLOUDAGENT_TOKEN` for a key given that way), the
agent, the project, the folder and the session's id; when more than one
organization is signed in on this computer, the prompt leads with the profile
(`mehdi · code-demo ❯`), so two terminals on two organizations stay apart (a
sign-in to another organization under the same profile name in another terminal
stops the session rather than let it go on as that organization);
each turn shows what the agent is doing as it does it (`● Edit src/a.ts`,
`● Run npm test · sandbox`, paths as your folder knows them) under a line that
says it is still working (on a `/where cloud` turn the start line says `the agent is on it · Ctrl-C stops it · cloud` once, and its calls carry no tag: `● Run npm test  2.4s`), and ends with how long it took, what it cost, what
the session has cost so far, the model and how much it read. `/status` has
the rest, the last run's id included.

File names and commands on those lines come from the tool calls' inputs,
which a project records only with `capture: full` in its AGENTS.md (runs
then keep each call's input and output, secrets masked). The default,
`metadata`, keeps the name, size and time, so the lines say `● Run` and
`● Edit`; cloudagent says so once a session and never turns it on itself
— as tracing tools treat tool arguments, keeping them is the project's
choice.

**Typed alone, a command with choices opens a list**, the same as `/model`:
↑↓ (or j/k) to move, Enter or a number to choose (`/theme`'s lists have no numbers; in `/model`'s **Model…** list typing searches, so letters and numbers go to the search: ↑↓ and Enter there), Esc for nothing. The
cursor starts on what the command typed alone always did, so Enter at once
changes nothing. The value it has now is ticked. A choice that ends in "…"
asks for the rest on the next line. They are `/where`, `/model` (the model, how hard it thinks, its thinking summary shown or not), `/theme` (how cloudagent looks and sounds: the colours, the status line, the session box, the job rows and the bell, each shown on a sample message and reply as you move through the list), `/permissions` (approvals, the sandbox and the sites it may reach), `/setup` (instructions, skills, sub-agents, MCP servers — each server's start, stop, tools, restart and removal from the file it is written in; a server hidden by one of yours, or one that cannot start, is only listed — extra folders, and the check), `/undo`, `/resume` (with New conversation and Find one…), `/export`, `/todos`, `/status`, `/sessions` and `/help` itself; `/help` marks them ▸. Each choice is a line the command takes, so
typing it out (`/model thinking on`, `/setup mcp off kit`) does the same thing straight
away. Without a terminal, a command typed alone prints its value and what
it takes, as before (also when the output goes to a file).

Type `/` and the commands show under the line, each with what it does; go
on typing and the list narrows (the folder's own commands and skills are in
it). ↑ and ↓ choose, Tab puts the chosen one on the line, Enter runs it, Esc
puts the list away. A message that itself starts with a slash is written `\/…`.

#### Where and how it works

| Type | What it does |
|---|---|
| `/where`, `/where local\|local+cloud\|cloud` | where this session works, the same three answers as the start question: **This computer only** (`local`: the agent sends nothing to the cloud; `/where send` does when you ask), **This computer, agents in the cloud** (`local+cloud`: your files stay here; the agent may send heavy jobs to the cloud as cloud jobs) and **The cloud** (`cloud`: each message works on a copy of your folder there; you apply what comes back). The same session either way: the side you move to is told what the last turns did. Outside a git repository `cloud` offers `git init` (not in your home folder or a folder of repositories); no keeps you where you are. `local+cloud` asks nothing: a cloud job that would take the folder needs git and says so |
| `/where web here\|cloud` | where the agent's web — search, fetch and browse — runs on this computer's turns, for this session. **cloud** (the default): search and fetch on CloudAgent's servers (below), and each browse in a fresh browser in CloudAgent's cloud, through the API's `POST /v1/browse` with the session's key, paid per call. In the cloud nothing stays open between calls and no sign-in is kept; up to 5 actions (click, fill, press, wait …) run before the page is read, as markdown, text or a screenshot (saved on this computer, its path given). The agent's `web.browse` `allowed_domains` goes with every call (written `*.example.com`: the cloud browser lets a site's sub-domains through, so a lock to one host alone is refused rather than widened), and an action its `deny` names is not run; its other settings are named as not applied. A call whose outcome is unknown is never repeated by itself. **here**: search and fetch from this computer's own connection, under the same names (`web_search`, `web_fetch`; search through DuckDuckGo's HTML page, a page read as text, public addresses only — this computer's own services and its local network are refused at the moment of connecting, every redirect too), and browse in the Chrome window set up with `cloudagent browser setup`. `/where local` keeps the web here too. Search, fetch and a cloud browse are not asked by default (`/permissions web ask` asks); a browse on this computer acts as you, in your Chrome with its sign-ins, and is asked every time. |
| `/permissions resources` · `memory <4Gi>` · `cpu <n>` · `off` · `save` | the CPU and memory this computer allows CloudAgent, for every open session, its agents and their commands. Asked once per computer, at the first session on this computer at a terminal: **Light**, **Balanced** (ticked), **Most** or **No limit**, each shown in this computer's figures. A script is never asked: it uses `CLOUDAGENT_CODE_RESOURCES` (`cpu=2,memory=4Gi`, `balanced`, or `off`) or the kept answer, else no limit. The agent's own `compute:` says what it asks, read as in the cloud; the limit in force is the lower of the two, and an ask over what this computer allows is named. `memory`/`cpu` set a lower ceiling for this session; `off` drops it; `save` keeps the session's figures for this computer. An agent that asks for more than this computer allows runs at the lower figure only after a yes (a script is refused; raise `CLOUDAGENT_CODE_RESOURCES`). With **No limit** CloudAgent holds nothing here, the agent's own ask included. Memory on macOS, and on Linux where `/bin/ps` is installed (procps), is **sampled**: about once a second CloudAgent adds up the memory of everything it started for this session and, when the total is over, stops the largest command and tells the agent why — a burst between two samples is not caught. CPU on macOS is held **by priority**: when CloudAgent's processes use more cores than allowed for about three seconds running, the busiest command is moved to macOS's background band (low priority) and the agent is told — it is never stopped for CPU, it gives way to the rest of the computer, so on an idle computer it still runs at full speed. Linux holds neither yet. What you run yourself (`!cmd`) is never counted or stopped. |
| `/permissions commands`, `/permissions commands time <90s\|30m\|2h\|default>`, `/permissions commands background off\|on` | each command's limits. **How long one may run**: 10 minutes by default (`timeout` in the agent's call stops one sooner); `time` raises or lowers it, from 10 s to 4 h, for builds and test suites that take longer. **Background commands**: allowed by default (a server, a watcher, a long build the agent checks on); `background off` refuses them, and the agent runs each command in the foreground. Both are kept for you, every session and every folder, and apply to sub-agents too. In the cloud a `timeout:` on the agent's flow line raises the 10 minutes the same way. |
| `/permissions steps`, `/permissions steps <n>\|off` | how many tool rounds in a row (a request to the model that asks for tools, and those tools) a turn on this computer takes before it **pauses and asks**: 25 unless you set another number (at least 5). At a terminal (keyboard and screen both) the turn waits on one question before that round goes on — none of its tools runs and no request is made meanwhile — `keep going? [y]es, 25 more · [n]o, stop here`, with how long the turn has run and why the last call ended; `y` goes on for as many again, `n` (or Enter) stops the turn as Esc does, and `go on` carries on with the same conversation. A message you send into the turn starts the count again; under `/permissions bypass` it is said, not asked. A turn from a script (`-p`, or output to a file), with no one to ask, stops after that many model rounds and says why on stderr and in its JSON result's `error`. Kept for you on this computer, in every folder (`~/.foldrun/code-prefs.json`); `off` takes the limit away (kept too). A turn that stops for any reason always says why. |
| the working row and the line under a long turn | while a turn runs, the working row counts its model rounds (`working 2:10 · 14 model steps`). A turn of five rounds or a minute and more ends with one line: its rounds, how long it ran and why the last call stopped in the model API's own word (`end_turn` done, `tool_use` still working, `max_tokens` cut off), or `stopped by you`. With the limit off and 25 rounds or more, it names `/permissions steps 25`. |
| web search and fetch on this computer's turns | on by default: web search and fetch are offered to every session, with or without `tools: [web]` in the agent's file; the agent turns it off with `disallowedTools: [web]` (or `web_search`, `web_fetch`, `web_browse` for one) and narrows it with `web.actions`, in its file or in the project's or organization's AGENTS.md, and `/where web` says why one was not offered. A turn on this computer can search the web and read a page through CloudAgent's own search and fetch, run on CloudAgent's servers by the API's `/v1/messages` server tools (`web_search`, `web_fetch`), never by the model's provider. They are offered only once the API has said it runs them itself (its `foldrun-server-tools` answer header, read from `GET /v1/models`, with the newest advertised version selected for each tool), only as the agent's `web.actions` allows, and only while the web is in the cloud (the default; not with `/where web here` or `/where local`, which search and fetch from this computer instead). Each shows as `● Search …` or `● Fetch …` · on CloudAgent's servers, and is priced per call as on the API. Docs come the same way, through one tool, `docs_read` (shown as `● Read docs <library>`; [Using the API](api-usage#server-tool-a-librarys-current-docs)): CloudAgent's own docs (`library: "foldrun"`, free) on every turn on this computer, a /plan turn included; any other library's current docs (from Context7, priced per look-up) whatever `web.actions` lists (it reads no page), but only while the web is in the cloud and not turned off — with the web off or here, and on a /plan turn, the API holds it to CloudAgent's own docs. It is offered only by an API that reads CloudAgent's docs with it (`docs_read_20261201`), and turned off alone with `disallowedTools: [docs_read]` or `[docs]`. Cloud code execution comes the same way (`code_execution`, shown as `● Run <command>` · cloud; [Using the API](api-usage#server-tool-anthropics-code-execution)): a command in a fresh CloudAgent sandbox with no network, offered only when the API names it for the organization (on for every organization unless the operator turned `code-run` off), not when the web is off or here, turned off alone with `disallowedTools: [code_execution]` or `[code]`, and charged at the compute prices. |
| `/where send <task>` | one task on a copy in the cloud; you stay where you are and its changes come back to apply. Needs git, offered as above |
| `/model`, `/model opus` | `/model` opens a list: **Model…**, **How hard it thinks…** and **Show thinking summary** (or Hide). Model… lists Sonnet, Opus, Fable and Haiku first, each marked **latest**, then every model CloudAgent has turned on that can be used here, grouped by provider; the ones that cannot fold into one row, **Unavailable here (N)**, and Enter on it lists them. ↑/↓ and Enter choose, Esc keeps it; Enter on the saved model writes nothing. Who pays, what cannot be used and why, and which names are checked: [The model list](#the-model-list). With a name (`sonnet`, `opus`, `fable`, `haiku`, a pinned version such as `opus-5.5`, a model id) it is set straight away; `fast`, `default` and `max` are no longer model names and are refused with the family to write. Either changes the `model:` line of the agent's file from the next message — for every run of that agent, as an edit and deploy would |
| `/model effort`, `/model effort high` | how hard the model thinks: `low`, `medium`, `high`, `xhigh`, `max`, or `default` (the model's own). `/model effort` opens a list, the current level ticked; with a level it is set straight away. It changes the `effort:` line of the agent's file (`default` takes the line out), read then written so an edit made meanwhile is never lost — so a turn on this computer and a turn in the cloud run the same level, from your next message. A model that has no such level runs at the nearest below it has, and one with none (an older Claude) at its own; that is said once. `/status` names the level. |
| `/model second`, `/model second openai/gpt-5.5`, `/model second none` | a second opinion: a model of another provider than the agent's that debates an idea or reviews the code when the agent asks (`tools: [debate, review]`). `/model second` lists the other providers' models, then asks which of the two it may be asked; with a model it is set straight away, keeping the tools already granted (both when neither is); `none` takes away `second_model:`, `debate` and `review`. One save to the agent's file; the tools are offered in turns on this computer and in cloud turns. Only what the agent sends goes to that provider; its tokens are billed as any model's ([Agents](agents#a-second-opinion-debate-and-review)) |
| `/model thinking on\|off` | show a summary of the model's thinking above its reply, in teal italics under `✻ thinking`, so it never reads as the answer or as tool output. Off by default; your choice is remembered for you on this computer, in every folder (`~/.foldrun/code-prefs.json`). It costs nothing more — the model thinks the same either way, and what is shown is the model's own summary, never its raw reasoning. Only on this computer: a turn in the cloud does not return it. The Claude 5 models give one; with any other model the session says once that none comes back. A long summary shows its first 30 lines. `/export --thinking [file]` writes this session's summaries with the conversation; plain `/export` leaves them out. What the model sent stays in this session's saved conversation on this computer (`~/.foldrun/code-engine/`, readable by you alone) — the model needs its thinking handed back as it came — and goes when the session is cleared; the list `/export --thinking` reads is not kept when the session ends. How hard the model thinks is `/model effort` |
| `/theme`, `/theme auto\|dark\|light`, `/theme band <colour>\|off`, `/theme accent <colour>\|mono` | how cloudagent looks and sounds, a command of its own (`/model` is the model and its settings). Typed alone, `/theme` opens a list: Auto, Dark and Light (the one in use ticked), **Band colour…** and **Accent…** (each a list of colours, your own `#rrggbb` in it when you have one, and **Other…** for any other; `/theme band` or `/theme accent` alone opens it), then the status line, the session box, the job rows and the sound, each row the other way from how it stands. These lists have no numbers: ↑↓ and Enter. As you move through a list, a sample message and reply under it show that row as it would look (on a terminal at least 40 columns wide and tall enough for the list and the sample; otherwise the list alone; on `TERM=dumb`, which cannot redraw, no list opens and `/theme` says how it stands and the words that change it): the real dark or light band, your band colour, the accent, or, with `NO_COLOR`, the plain marks; on the status line, session box and job rows, what would stay under the prompt and under the working line. Enter keeps the row under the cursor; Esc keeps nothing, and moving never keeps anything. The sound's row only says what it does: the bell does not ring while you choose. There are no named presets. In the shared session only `/theme line`, `/theme box` and `/theme jobs` (with or without on\|off) run; the list, the colours and the bell ask you to go back first. `auto\|dark\|light`: the band behind each message you send (your message on a grey band, the full width, so it stands apart from cloudagent's answer and its thinking); `auto` (the default) follows the terminal's background (`COLORFGBG`), `dark` or `light` sets it. `band #969696` (any `#rrggbb` or a colour name) puts that colour behind your messages instead, with black or white text, whichever reads better on it; `band off` is the theme's grey again. `accent violet` (cyan, blue, teal, green, amber, orange, yellow, pink, red, or `#rrggbb`) colours cloudagent's marks and its name, `accent mono` (the default) is black and white; `CLOUDAGENT_ACCENT` sets it for one start. Typed with no word in a session whose input or output is not a terminal, it says how they stand; in the list, Enter on the ticked theme says it too. On a turn on this computer you can ask the agent instead ("make my messages grey") and it changes them itself with its `display_settings` tool, which changes colours only (a `/where cloud` turn cannot: type the command; a `/plan` turn or a script's turn without `--yes` only reads them). Remembered for you with the other display choices (`~/.foldrun/code-prefs.json`). With `NO_COLOR` or output that is not a terminal there is no colour, and the marks (❯ ┃ for you, ◆ for cloudagent, ✻ for thinking, │ for code and tools) tell them apart |
| `/theme line on\|off` | the status line under the prompt, dim, while it waits for you: the conversation's name (`/rename`), its id, the model, effort, the conversation's size in tokens, how long its cache has left (or that it expired), where it runs and what it has spent: **this request** and the **session**, each as what cloudagent charged beside what Claude Code would pay for the same tokens at Anthropic's list price (`session: cloudagent $0.196 · Claude Code $0.163`; *list price* when a call was on another provider's model). The figures are the platform's own: each reply through CloudAgent's API carries its call id (`foldrun-call-id`), and after the turn cloudagent reads what those calls were charged (`GET /v1/organization/usage/calls`, `cloudagent usage --calls --ids`). Where the platform has not answered (an older platform, a call still closing), the figures are worked out from the tokens and the price list and start with `≈`. On a narrow terminal it goes onto a second or third row, broken between fields; it hides while the `/` list is open or the line is longer than a row. On by default; off is kept for you in every folder |
| `/theme box on\|off` | the **session box**, on by default: one framed box about 90% of the terminal's width under the prompt while it waits, and under the working line while a turn runs, so it is always on the screen. Its fields sit side by side over at most three rows: the project, the conversation's name, the credits left (`1,240 credits left`;with a plan `Pro · 2,140 credits left · weekly limit 32%`, the whole balance and how much of the week is used; at a full limit `Pro · weekly limit reached · top-ups pay · 500 credits left`; a member scoped to some projects is not shown the organization's money and sees `plan Pro`; an older platform, `plan Pro · credit 7% used`, else the busiest window, `plan Pro · month 42% used`; read with the turn's own plan check), then what the status line shows (model, effort, size, cache, where it runs, what it spent, the organization and the conversation's id); under them, `❯` and your last message on one row, cut with `…`. The start's header is the same kind of box, its fields side by side in a few rows. The tab's title says `cloudagent · <project>` (the old title is put back on exit where the terminal keeps one). Below 60 columns, or on a screen too short for it, the plain status line instead; nothing of it in `-p`, `--task` or a pipe. It is drawn under the prompt, not pinned to the top of the screen: a box pinned there needs a scrolling region, and Apple Terminal and xterm then drop every line that scrolls up out of it, so the conversation would be missing from the scrollback. `off` brings back the status line (`/theme line on\|off`) and the seven-row header; kept for you in every folder While a draft is longer than its row, the box makes way until the draft is shorter or sent, as the status line does. |
| `/theme jobs on\|off` | the background jobs while a turn works, a row each under the working line, each with its own spinner: where it runs (`here` in the sandbox, `outside the sandbox` for `bash_outside`, `cloud` for a cloud agent), what it is, how long it has run and its id (`b1`, `o1`, a run id); four at most, the rest counted. Every running sub-agent, here or in the cloud, has an **Agent** row (`Agent · explore: read the tests · 8s · here`) that is always shown. On by default; `off` hides the command rows for you in every folder (the agent still has them; agent rows stay) |
| `/theme bell on\|off` | the terminal's bell when cloudagent needs you: a turn waiting on an `allow?`, a question or the patch to apply (at most once in 5 seconds), and the end of a turn longer than 20 seconds. On by default; saved for you in every folder. Your terminal decides what the bell does (a sound, a flash, a badge on the window) |

#### The model list

What `/model`'s list of models (**Model…**) shows, and what it checks.

**Choosing.** Typing searches every model, the unavailable ones too. The agent's saved model, if it is none of the rows above, comes first, ticked: when it is a model of the list (a pin such as `opus-5.5` is read as the model it runs as on the organization's provider in the cloud; on this computer as Anthropic's model, where a bare Claude id goes; `claude-opus-5-5` with no provider is read the same way), its row shows that model's price, payer and **not usable here** as any row does, unless its route is refused, when it shows that refusal only; a name the list does not have says nothing about whether it can run, unless a refusal the platform sent covers it (its route's, or the organization's for its provider), which it then says, as Enter and typing it do. The saved choice is ticked exactly, so `opus` (the latest) and a pinned `opus-5.5` are two rows. ↑/↓ and Enter choose, Esc keeps it. Enter on the saved model writes nothing: it is kept, with what blocks it said when that is known; a saved model the list no longer has is kept that way too, but typing it again is checked as any name is, so pick a listed one to replace it. In the cloud, a Claude version written without its provider (`opus-5.5`, `claude-opus-5-5`) runs on the organization's provider, so when only another provider lists it, it is refused with the id to write instead (`anthropic/claude-opus-5-5`) when that one is usable, else with what blocks it. A model chosen from the list is checked the same way as one typed: a model of the list that is not usable here is refused with what blocks it (in the cloud a family name too, when the platform says which model it runs there and that model is not usable; on this computer, on a plan, as its tier's model; otherwise a family is kept as a name, for the platform to resolve, unless the whole organization is refused, or the provider it goes to (Anthropic on this computer, off a plan and off a subscription's login) is withdrawn).

**Price and who pays.** Each row says who pays when the platform says so, in the platform's own words, such as **credits** (including any [welcome credits](budgets-and-billing.md#welcome-credits)). See [budgets and billing](budgets-and-billing.md#models-paid-from-credits). A model not usable here says **not usable here**, with what blocks it in the platform's own words when the platform gives one. A line under the list shows the price per million tokens of the row under the cursor, when the platform sends one. The price and the payer are each shown only when the platform gives them: a price alone does not say who pays.

**What cannot be used.** When the platform says the organization's use of CloudAgent's models is refused, every model on CloudAgent's keys is not usable here (a model that was usable shows that reason; one already blocked keeps its own), and so are the families in the cloud and the pins that run on them, except on your Claude subscription; on your Claude subscription, Anthropic's models stay as the platform lists them, since the subscription serves them; on this computer, where the platform turns own keys off, they are then shown usable with no payer, whatever the platform says of its own Anthropic key, because the subscription's login serves them there too (with own keys on, a call from here uses the key, so the platform's word for the key stands). The operator's own credential, when the platform runs the organization on it with own keys off, serves Claude from here too, so Anthropic's models show usable with no payer, unless the organization is refused, which refuses that credential as well, or the platform has withdrawn Anthropic altogether, which the operator's credential cannot restore (a subscription's login still serves Claude within the plan then; a second opinion, billed apart, does not). When the organization runs in the cloud on CloudAgent's models and the provider CloudAgent gives it cannot be had (withdrawn, its key gone), the families and the bare pins, which run on it, are not usable, with the platform's reason; a model named with another provider is checked as usual.

**When the list cannot check a name.** If the list cannot be read, the list says so (only the four families are offered, with the agent's saved model if it is another; typing in the list only searches its rows, so for any other name press Esc (twice when a search is typed: the first clears it) and type `/model <id>` at the prompt, which reads the list again and keeps the name unchecked if it still cannot be read); in the cloud, an organization on its own provider key, a platform that runs agents on its own key, or an agent with a `provider:` block of its own (in its file, or from its project's `AGENTS.md`, its `project.md` when there is no `AGENTS.md`, or the organization's `AGENTS.md`), is said there too, and so is a key that cannot read the project's or the organization's `AGENTS.md` to tell, or a platform that does not say how the organization's models run: the list does not check a name then; it is saved as typed and the runner resolves it for that provider. In the cloud, on the organization's own provider key, the list does not check names (see below), so a key of yours that stopped working is not caught here. When the platform turns own keys off, an agent's own `provider:` block is refused, which the list says: the agent does not run until the block is taken out, and while it is in the agent's own file the platform refuses to save that file, so take the block out before choosing a model. The agent's own file is read again before any save, so a key that cannot read it saves nothing. An organization with no provider for its models in the cloud now is said as well: only an agent with a `provider:` block of its own runs there (none, when the platform turns own keys off), so a name typed as `/model <id>` at the prompt is kept unchecked, and changing it alone does not make the agent run.

#### Giving it a job

| Type | What it does |
|---|---|
| `/plan <task>` | the agent reads the folder and says how it would do the task: which files, which commands, what could go wrong. Nothing is changed, run or sent in that turn — every such call is refused without asking. On this computer |
| `/goal <what must be true>` | sets a goal for the session, e.g. `/goal the tests pass`. The agent works toward it and ends each reply with whether it is met; while it is not, the session sends it on by itself, up to 8 turns in a row. On this computer it asks before each change and command (what you already allowed with "always" stays allowed); in the cloud each turn's patch is yours to apply, and a patch you do not apply, a stopped turn or a failed one hands back to you. Ctrl-C stops it. When it first says the goal is met, one more turn checks it from the start before that is accepted. The agent still judges its own goal, so look at the result. `/goal` shows it, `/goal clear` drops it, `--continue` keeps it (not its check). **With your own check:** `/goal --check "npm test" the tests pass` shows the command and asks once; each time the agent says the goal is met the command is run in the folder, and the goal is met only when it exits 0. A failing check's output goes to the agent and it carries on (within the 8 turns); a check that takes over 10 minutes is stopped and the goal waits. Ctrl-C stops a running check and the goal waits. On a pass the session lists the files the agent used Write or Edit on since the goal was set — the agent can change the tests a check runs, so look. The check always runs on this computer: after a cloud turn, on the folder as the applied patch left it |
| `/review` | the agent reviews what is changed and not committed (staged, unstaged and new files), and changes nothing. On this computer only — the cloud's copy has no git history, so `/where local+cloud` first. It looks at the changes through its own tools, each asked like any other |
| `/init` | the agent writes this folder's `AGENTS.md` (or brings it up to date): what the project is, how to build, test and run it, its conventions |

#### What it can use

| Type | What it does |
|---|---|
| `/permissions`, `/permissions reset` | what you allowed for the session with `a`; reset asks again |
| `/permissions strict` | on this computer a few commands that only look run without a question: `pwd`, `date`, `ls`, and `git status`, `diff`, `log`, `show`, `ls-files`, `rev-parse`, `branch` — only in a plain form (one command, no pipe, redirect, quote, variable or glob, no path outside the folder), with only the options CloudAgent names, run in the session's folder with git's hooks, monitor program, signature check and outside diff tools off. A git lookup is asked after all when the folder is not the repository's own top, when the repository's config names anything beyond the plain settings (a filter, an include), or — for `status`, `diff` and `ls-files` — when a filter program such as Git LFS is configured. `ls` is asked for a path that leads out of the folder through a link. Anything else is asked. `strict` asks for these too; `/permissions relaxed` goes back. The choice is kept for this computer, as bypass is (FOL-397); `/permissions relaxed` or `reset` ends it. |
| `/permissions bypass` | **nothing is asked** on this computer: file changes, commands, a sub-agent's calls, and commands outside the sandbox (`bash_outside`) all run unasked, as you, with your full access — like Claude Code's `--dangerously-skip-permissions`. The sandbox stays as it was for the commands that use it. The status line starts with **BYPASS** in red while it is on. **The choice is kept** for this computer (FOL-397): every new session at a terminal, `/resume new` and a resumed conversation start in bypass, and the start screen says **BYPASS** in red. `/permissions relaxed` or `strict` turns it off and keeps that instead; `/permissions reset` forgets it. A script's turn (`-p`) never starts in it. **No question at all** (owner, 27 Nov 2026, FOL-411): every yes/no cloudagent would ask is answered yes, with one grey line saying which — sending files the cloud has not had (*send it?*), putting a cloud turn's or a cloud job's changes into the folder, another session's message into a turn, `git init` for the cloud, an agent's `compute:` over what this computer allows, waiting for the plan's reset, starting an MCP server, and the questions of `/rewind`, `/goal … --check`, `/permissions sandbox off` and a project rename. A kept bypass answers the start's questions too (making the project or its coder agent). A question the agent itself asks you (`ask`) still waits for your answer. A yes given by bypass is not kept: after `/permissions relaxed` new files are asked about again. A `/plan` turn still changes nothing, and a script's turn (`-p`) still takes only `--yes` |
| `/permissions web ask\|bypass` | whether the agent's web calls are asked first, kept for you in every session. **bypass** (the default): search, fetch and a browse in the cloud run without a question; **ask**: each is asked first. A browse on this computer is always asked — it acts as you, in your Chrome. Search and fetch run on CloudAgent's servers inside a model call, so with **ask** in the cloud only the browse can be asked; use `/where web here` to have every search and fetch asked. A `/plan` turn sends nothing. |
| `/permissions rm <n>` | **always in this folder.** At a command's question on this computer, `f` keeps a rule for the folder: from then on, in every session there, what the rule covers runs without a question. You are asked which rule before it is kept — **exactly this command**, or **every command that starts with** its first word or two (`npm test`, `git status`; a second word counts only when it reads as a subcommand, not a file or an option). A start is never offered for a program that runs another (`sh`, `bash`, `sudo`, `env`, `xargs`, `find`, `ssh`…), nor for an interpreter on its own (`python`, `node`, `npx`, `make`…): those can be kept only as the exact command. A command joined from several (`&&`, `\|\|`, `;`, `\|`) runs unasked only when **every** part is covered. Some commands are never covered, whatever the rules say, and are asked each time: one with `$(…)`, backticks, `$'…'`, a subshell or a group, or the shell's own grammar (`if`, `for`, `{ …; }`, `time`, `coproc`); one left in the background (`&`, `&>`); a here-document; control characters, a space that is not a plain one, or more than one line; a redirect to a file outside the folder (`/dev/null` and the command's own streams are fine); and a joined command that changes directory, names its command another way (`command`, `eval`, a variable, `X=1 …`) or redirects to a file at all. A rule allows the command as written, not what its scripts contain: `npm test` kept is `npm test` whatever `package.json` says by then — without the sandbox a change to that file is still asked. Rules are kept in `~/.foldrun/code-permissions.json`, by the folder's real path, readable by you alone — never inside the folder, so a project cannot bring its own. `/permissions` lists them with numbers, `/permissions rm <n>` removes one, `/permissions reset` leaves them (it forgets the session's `a` answers). `/permissions strict` does not use them, and a sub-agent's commands are always asked. With the sandbox on, a command inside it is not asked anyway, so the rules matter with `--no-sandbox` (or where the sandbox cannot start and you chose to go on without it). A command sent **outside** the sandbox (`bash_outside`) can never be kept: it is asked every time. If the rules file cannot be read, nothing is covered and no rule is added until it is mended or removed |
| `/permissions sandbox [on\|off\|allow <site>\|deny <site>]` | the sandbox the agent's commands run in **on this computer**, on macOS, Linux and WSL2 (on Linux it needs the `bubblewrap` package; the message says so if it is missing). It is on by itself, put up at your first message. Inside it a command can **write** only in the folder and a private temp folder (never git's hooks or config), can **read** everything but where keys are kept (`~/.ssh`, `~/.aws`, `~/.foldrun`, …) and starts without the variables of your shell that hold keys (`GH_TOKEN`, `AWS_SECRET_ACCESS_KEY`, a `DATABASE_URL` with its password, the ssh agent — `/permissions sandbox` names the ones left out), and can reach **only** the built-in list of package and code sites (npm, PyPI, GitHub, …) plus the ones you add. So a command inside it runs **without a question**, as in Claude Code; `/permissions strict` asks for each anyway, and a sub-agent's are always asked. Changes to files (Write, Edit) are asked as before. When a command needs to leave it — a push with your keys, a file outside the folder, a site that is not allowed — the agent asks to run it outside (`bash_outside`): the command is shown whole, marked **OUTSIDE the sandbox**, and asked every time; there is no "always" for it. While a command outside runs in the foreground, the jobs the turn left running inside the sandbox are paused and resumed after it, so none of them can change the script it runs (one started with `run_in_background` ends them instead); if they cannot all be paused for sure, the command is not run. It fails closed: where it cannot be put up (the `bubblewrap` package missing on Linux, Ubuntu 24.04's AppArmor rule — the message says what to install — or Windows without WSL2) no command runs and no file is changed until you choose `/permissions sandbox off`, `--no-sandbox` or `/where cloud` — the turn still answers: the agent reads and searches the folder, and each command or change it tries is refused with the reason, never asked first (a folder that holds or sits in a place keys are kept, such as your home folder, is not read either). Verbs: `/permissions sandbox` (what it lets through), `allow <site>` / `deny <site>` (yours, this session; `*.example.com` works), `off` (asked; every command is then asked and runs as you), `on`. Not inside it: the `!commands` you type, a goal's check, and an MCP server at a web address — those are yours. An MCP server that is a program runs inside it; with the sandbox off it would run as you, which is a separate yes. Off for a script by your own environment only: `FOLDRUN_CODE_SANDBOX=off`. Known limits: on macOS a process that leaves its session keeps the rules it started with; what an existing git hook runs is project code A command inside that reaches a site not on the list is **asked about by the site's name while it runs** (*a command inside the sandbox wants to reach commons.wikimedia.org — allow?*): a yes lets it through, still inside the sandbox, and keeps the site for the session, as `allow` does; a no refuses it for the rest of the turn. Only a plain site name on ports 80 and 443 is asked about — an address, `localhost` or another port is refused, and nothing is asked between turns or in a script's turn (`-p`). A command the agent starts in the background (Bash `run_in_background`, for a dev server or a watcher) is asked like any command; reading what it printed, waiting for it and stopping it are never asked; text it types into the job's input is shown whole after `>` and, with the sandbox off or under `strict`, asked every time with no always. Background jobs end with the turn. A command inside the sandbox cannot listen on a port, so to test the app it is building in the browser the agent starts the dev server with `bash_outside` and `run_in_background` (asked, job `o1`), opens `http://127.0.0.1:<port>` with the web tool and stops it after. Starting it ends whatever commands inside the sandbox left running; while it runs, every call that is ever asked is asked again — no earlier always or folder rule stands, and commands inside the sandbox are asked too — because the server can run what changes in the folder as you. |
| `/setup`, `/setup instructions` | `/setup` opens a list of what the agent reads and reaches here: Instructions, Skills, Sub-agents, MCP servers, Extra folders, Check setup. `/setup instructions`: the instruction files the agent reads here, and how big each is |
| `/setup skills`, `/<skill> [what to do]` | the folder's [skills](#what-the-agent-reads-in-your-folder); a skill's name uses it for this message. What follows the name fills the skill's `$ARGUMENTS`, `$0`… and `$name` (else it is added as `ARGUMENTS: …`), and the tools its `disallowed-tools:` names are off for that turn ([Skills](tools#skills--procedure-not-capability)) `/setup skills import <folder\|file.skill\|file.zip\|claude:<name>\|codex:<name>> [library] [as <name>] [overwrite]` brings a skill from elsewhere into your project (or library) — the same review as `cloudagent import`, asked y/N, installed in the project on the platform (not this folder's files); `claude:`/`codex:` alone opens the list; `~/` is your home. `/setup`'s list has it as "Import a skill…". |
| `/<command> [words]` | one of the folder's own commands (`.claude/commands/<name>.md`): its text is the message, `$ARGUMENTS` what you typed after the name |
| `/setup agents` | the sub-agents the agent can hand a job to with its `agent` tool. A sub-agent starts with an empty context, and only its answer comes back. **On this computer**: `explore` (reads only — never asked, and refused outside what may be read) and `general` (the six tools), plus your own in `~/.foldrun/agents/<name>.md` and the folder's `.claude/agents/<name>.md` (frontmatter `name`, `description`, `tools`; then its instructions — tools never wider than Read, Write, Edit, Glob, Grep, Bash; a built-in name is never replaced, yours comes before the folder's). One that can change or run things is asked at each call with its source shown, and each of its changes and commands is asked again — an "always" you gave the session does not reach into it (from a script, `-p --yes` covers it: changes inside the folder, commands in the sandbox); its edits are in `/undo`. **`sandbox: own`** — the field a cloud agent's file uses, at the top or in `guardrail:` — gives the sub-agent a sandbox of its own on a private copy of the folder (the files git would list, never `.env` files or links): it runs as a separate process with a short list of plain variables, its commands run unasked inside walls on that copy alone, this folder and CloudAgent's own folders cannot be read from inside them, and sites off the sandbox's list are refused. What it changed comes back as one patch (a new file this folder's ignore rules leave out does not come back), which you are asked about with the diff (**d**, **f** file by file) before anything goes into the folder; under `-p --yes` it goes in, under `-p` alone it is kept and not put in. At most two such workers run at once on the computer, across every session; a third waits for a slot. A stop ends everything the worker started; the patch is taken only once nothing of it is left. Anything that would not stop, or anything still holding its copy, keeps the slot held, and nothing it changed is taken. The copy of a session that crashed is removed by the next worker. It is refused before it starts, never run with less: with the sandbox off, in a `/plan` turn, in a folder not in git, with MCP servers of its own, or on a Node older than 22.13 (its built-in SQLite holds the lock the slots are shared under). **Its own MCP servers**: a definition may name servers with `mcpServers:` — the same field, in the same shape, that a cloud agent's file uses (name → `command`, `args`, `env`, or `url`, `headers`), so the file means the same when it is deployed. Here such a server starts for that sub-agent's job only and is stopped when the job ends; its tools go to that sub-agent's conversation and never into the session agent's context (`/status context` says so, and `/setup mcp` does not list it). Nothing starts without your yes to that server for that sub-agent — the question names the sub-agent and shows what would run, and a file in the folder gets no yes by being there. **y** is for that one job; **a** keeps the yes for that server of that sub-agent on this computer until its entry, its program or a script of the folder it starts from changes. `/setup mcp` lists these servers as `<sub-agent>:<server>` with whether a yes is kept, and `/setup mcp forget <sub-agent>:<server>` takes it back. A definition may have none of the six tools and only its own servers (`tools: []`). Each of its tool calls is asked. A secret is handed by name (`${NAME}`, from your environment) in `env` or `headers` only; a server this computer cannot start as written (a secret in the address, say) stops the job before it begins, and the agent is told why. **In the cloud**: `/setup agents` also lists your project's agents, which a cloud job without the folder runs as (`cloud_jobs` with `folder: false`; see [Cloud jobs, from this computer](#cloud-jobs-from-this-computer)). The `agent` tool itself works on this computer only. At most 8 sub-agents and 120 of their model calls for one message |
| `/setup mcp` | MCP servers for the agent on this computer. They are named in `.mcp.json` in the folder (the project's, the shape other coding tools read) and `~/.foldrun/mcp.json` (yours; a name in both is yours). **Nothing starts without your yes to that server**: `/setup mcp on <name>` shows what would run now — the program as found on your PATH and its arguments, or the address; the names of the variables and headers it is handed, never their values; the scripts of this folder it starts from — and asks. The yes is kept (`~/.foldrun/code-mcp-approved.json`) for exactly that: a changed entry, program or script stops the server and asks again. A stdio server runs inside the session's sandbox (`/permissions sandbox`; as you, with no sandbox, when that is off), for the session, started with the plain names of your shell (`PATH`, `HOME`…) and what its entry's `env` names — never this session's keys. A remote server (`"type": "http"` or `"sse"`, a `url`) is reached through the same sandbox's site list: its site must be allowed (`/permissions sandbox allow mcp.example.com`), or the connection is refused there; with the sandbox off it connects directly, as you. **Every tool call is shown whole and asked** ("always" covers one tool for the session); a server's claim that a tool only reads is not taken, and what a server says about itself is shown to you (`/setup mcp tools <name>`), never given to the agent as instructions. A secret is never written in these files: `"env": {"TOKEN": "${TOKEN}"}` or a header `"Authorization": "Bearer ${TOKEN}"` reads it from your environment when the server starts; a program's arguments and an address may read only `${HOME}`, `${USER}` and `${FOLDRUN_PROJECT_DIR}`. Verbs: `/setup mcp` (list), `on`, `off`, `restart`, `tools`, `forget <name>` (takes the yes back), `never` / `allow <name> <tool>`, `add <name> [--project] [--env NAME]… -- <program> [args…]`, `add <name> [--header "Name: ${VAR}"]… <https address>`, `rm <name> [--project]`, `login <name> [--client-id <id>]`, `logout <name>`. **Signing in with OAuth**: a server at an https address that has your yes (`"type": "http"`; not SSE, not a program) may sign in instead of taking a token in a header. `/setup mcp login <name>` finds how it signs in from its address alone (its protected resource metadata, then its authorization server, which must offer PKCE S256 and say who it is on its answers), registers cloudagent there when the server allows it (or uses `--client-id` for an app you registered with the redirect `http://127.0.0.1/callback`), shows where it signs in and what it asks for, and opens your browser; the answer comes back to `127.0.0.1` on this computer. The token is for that server only (RFC 8707), kept in `~/.foldrun/code-mcp-oauth.json` (readable by you alone; never in `.mcp.json`, the conversation or anything the agent sees), and renewed when it runs out — one session at a time, so two sessions never spend the same refresh token. A sign-in belongs to that entry — this folder, its file, its name and address — so the same server named in another project is not signed in by it, and a sub-agent's own servers never use it. A token the server refuses mid-session is renewed and the request sent again only when it changes nothing; a tool call is never sent twice (you are told it may not have run). `/setup mcp logout <name>` deletes the token on this computer, and so do `forget` and `rm` (a yes given again never brings an organization back by itself). A new sign-in, or a sign-out, asks again about tools you allowed with "always"; a server signed in again in another session is used by this one after `/setup mcp restart`. A server that did not start for want of the sign-in starts once you are signed in. Only https addresses sign in. Not yet: a server that requires pushed authorization requests, revoking at the server on logout. An entry that sends its own `Authorization` header cannot also sign in. Limits: 100 tools a server, a call 10 minutes unless the entry sets `timeout` (ms), no redirect followed, no resources or prompts; `/setup mcp restart` reads a changed tool list. A `/plan` turn starts and offers none. **In the cloud** the agent has the MCP servers its own definition names (`mcpServers:` in its `agent.md`, secrets from the vault); the agent on this computer reaches them by handing that agent a job (below) |
| `/setup hooks` | your own commands at fixed points of a turn **on this computer**, in Claude Code's format, read from the files Claude Code reads: `~/.claude/settings.json` (yours, every folder; `$CLAUDE_CONFIG_DIR` moves it), `.claude/settings.json` (the folder's) and `.claude/settings.local.json` (yours, for this folder) — `"hooks": {"PreToolUse": [{"matcher": "Bash", "hooks": [{"type": "command", "command": "…", "timeout": 60}]}]}`. Events run: **PreToolUse** and **PostToolUse** (each tool call, the sub-agents' too; `matcher` is the tool name or a pattern over it, empty or `*` for all, and a command run outside the sandbox counts as `Bash`), **UserPromptSubmit** (a message you typed, before it is sent) and **Stop** (the reply is finished). Others are listed as not run; only `type: "command"` hooks run, and not yet one with `if`, `once` or `async` (listed as not run), nor one whose command is built at run time (`eval`, `xargs`, `sudo`…; `env`, `exec`, `nohup` and `source` are followed to what they run); `"disableAllHooks": true` in any of the three files stops them all. A hook that `cd`s before running a script by a relative path is not run (name it by its full path, `"$CLAUDE_PROJECT_DIR/…"`), since which file runs cannot be told ahead. For the same reason these are not run: a command that holds both a double quote and a `$( … )` or a backtick (run the helper as a part of its own), one that sets `PATH` (`PATH=… x`, `export PATH=…`, `env PATH=…`), `env` that clears `PATH` or changes folder (`-i`, `-u PATH`, `-C`), a wrapper option cloudagent does not know (`env -S`, `command -v`), and, after a `cd`, a bare program name while your `PATH` has a relative entry. The script's bytes are checked just before the hook starts, not held while it runs: a program already running in the folder could still swap a script in that moment, so give your yes only in folders you trust. A hook gets the event's JSON on stdin (`tool_name`, `tool_input`, `tool_response`, `prompt`, `stop_hook_active`, `last_assistant_message`, `cwd`, `permission_mode`) and `CLAUDE_PROJECT_DIR` / `FOLDRUN_PROJECT_DIR`; it runs as you, **outside the sandbox**, with your environment minus this session's keys, for at most its `timeout` seconds (60 by default, 600 at most; everything it started is stopped then). **What it can do**: exit 2 refuses, with what it wrote to stderr as the reason (a call is refused and the agent reads why; a message is not sent; a finished reply is sent on); JSON on stdout may say `"decision": "block"` with a `reason`, `hookSpecificOutput.permissionDecision: "deny"`, `updatedInput` (a PreToolUse rewrite of the call), `additionalContext` (what the agent reads), `systemMessage` (shown to you) or `"continue": false` (on a UserPromptSubmit or Stop hook it ends there; on a PreToolUse hook it refuses that call and on a PostToolUse hook its reason goes to the agent, since cloudagent does not end a turn from inside a tool call); a PreToolUse hook's `additionalContext` reaches the agent with that call's result; a UserPromptSubmit hook's plain output is added for the agent. A hook's `allow` does not skip cloudagent's own question or walls: a rewritten call is asked about and checked as if the agent had sent it. A hook that fails, prints JSON that cannot be read or runs past its time refuses nothing: you are told and the turn goes on. A Stop hook sends the agent on at most 3 times in a row; never after a `/plan` turn. **Nothing runs without your yes to that hook as it is now**: `/setup hooks` lists every hook, numbered, with its state; `/setup hooks on [n]` shows what would run and asks; the yes (`~/.foldrun/code-hooks-approved.json`) is to its file, event, matcher, command, timeout and the bytes of the program or script of the folder (or of your Claude settings folder) it runs — any of them changing asks again. A yes holds in the folder it was given in, for a hook of your own settings too (a command like `npm test` runs what each folder's own files say); a file a hook runs that cannot be fingerprinted (over 5 MB, not a plain file) cannot be said yes to, and a hook is read again just before it runs. `/setup hooks off [n]` takes it back. The command is shown as it runs: a tab or any character that is not plain printable ASCII is written as an escape. A script's turn (`-p`) runs the hooks you said yes to, says on stderr which wait, and Ctrl-C ends a hook that is running. With a UserPromptSubmit hook on, a message typed while a turn runs waits for the turn's end (as Tab queues it), so the hook sees it first. Not run: in a `/plan` turn; UserPromptSubmit and Stop on a turn in the cloud (a cloud turn runs the project agent's own `hooks:`, [Hooks](hooks.md)); inside a `sandbox: own` sub-agent's worker (its changes still come back to you as a patch). |
| `/setup dirs [path]` | another folder the agent on this computer (and its sub-agents) may **read** without asking, for this session. A change there is still asked every time, `/undo` does not cover it, and it is not sent to the cloud. Refused: the disk, your home folder, and anything that holds or is inside where keys are kept (`~/.foldrun`, `~/.ssh`, `~/.aws`, `~/.gnupg`, `~/.config`…). `/setup dirs` lists them; `/setup dirs --rm <path>` takes one away. Before a later cloud turn is told what was said in turns that read there (or used an MCP server), you are asked |
| `/setup check` | checks what a session needs and says each plainly: Node, git, whether the folder is a repository, its instruction files, the platform, and whether your sign-in reaches the project and its agent. Changes nothing |

#### Its changes

| Type | What it does |
|---|---|
| `/diff` | what is changed in the folder now; in a folder with no git it says so, and `/undo` takes back what the agent changed on this computer |
| `/undo` | everything that can be taken back, newest first: the last patch applied from the cloud, and each turn on this computer. Typed alone with nothing applied from the cloud, it lists the turns |
| `/undo patch` | take back the last patch this session applied (refused if the folder changed since) — exactly what went in, so after a patch taken file by file, those files only |
| `/undo <turn>` | takes back what the agent's Write, Edit and MultiEdit changed on this computer. `/undo` lists the turns of this conversation that changed files; `/undo 3` shows what would be put back for turn 3 and every turn after it, and asks. A copy of each file is kept (in `~/.foldrun/code-checkpoints`, yours alone, the last 20 turns, 50 MB) just before the agent changes it, and the file is looked at again right after. It is strict: a file is put back only if nothing but the agent's own recorded writes touched it since — one file changed by you, a command or another program stops the whole rewind before anything is changed, and there is no force. Not covered: what a command (`Bash`) changed, a patch from the cloud (`/undo`), files outside the folder, links, files over 5 MB. The conversation stays; the agent is told what was put back |

#### Conversations

| Type | What it does |
|---|---|
| `/resume [number\|all]` | the earlier conversations of this folder (the last 100 that `/resume new` left; the list shows the newest 20, `/resume all` every one), then the project's conversations in the cloud that this folder does not keep (marked so; the agent reads their turns from the platform), each by its name — what `/rename` called it, else its first message — and its date. Typed alone, the list takes typing: what you type narrows it to the rows holding every word, under a first row that runs `/resume find` with them (↑/↓ still move, Esc clears what is typed, then leaves); `/resume 2` goes back to one, on the side it was last worked on, and keeps the current one in its place; what you allowed with "always" is asked again. Each side reads its own conversation again; what the other side did in it is not retold |
| `/resume new` | a fresh conversation |
| `/resume find <words>` | find a conversation of this folder by what was said in it, and go back to it. It reads the whole text kept on this computer — what you wrote, what the agent answered, tool calls and what they printed (an error a command printed is found though nobody typed it) — never the model's thinking. Every word must be on one line, in any case; `"a phrase"` in quotes is one word. Each match shows the conversation's name, its date, the turn among those kept on this computer (`local turn 3`: turns made in the cloud are not counted, nor ones summarised away), who the line is from, and the line; type its number to go back to that conversation on this computer, Enter to stay. A conversation gone back to is read again whole by the agent, so its answers are asked about before they go to the cloud. Only conversations worked on this computer are searched: a turn in the cloud keeps its conversation on the platform. Where a long conversation's older part was summarised, the summary is what is searched. Conversations from before CloudAgent 30.6 are found once a turn has been made in them again |
| `/rename [name]` | the one rename. `/rename <name>` names this conversation (80 characters at most) on this computer and on the platform, so `/resume`, `/resume find`, `cloudagent sessions`, `cloudagent sessions search` and the dashboard's Conversations show the same name wherever it is worked on. Typed alone it opens a list: **This conversation…**, or **This project…** — which warns first that every webhook URL of the project changes (as `cloudagent project set name` does), renames it, names the flows whose URLs changed, and the session goes on under the new name |
| `/compact [what to keep]` | summarises the conversation of the side you are on, and the next turn there starts from the summary; what you type after it is what to keep in particular. **On this computer** it is one summary turn of the kept conversation; if it does not finish, the conversation stays as it was. The same summary is made by itself while you are away, just before the cache expires (see `/status compact`). **In the cloud** it sends one run of the conversation with `compact: true` (no folder is sent): the agent writes a checkpoint summary with no tools, billed like any run, and later turns of that conversation start from it instead of losing their oldest turns. It says "cloud conversation summarised — the next cloud turn starts from it" (and "N earlier turns were not in it" when some were too old to fit); if it fails or is stopped (Ctrl-C), the conversation is as it was, and on a platform without it, it says so. A summary whose outcome is not known yet (its answer was lost) is checked by the next `/compact`, which never starts a second one. The platform also summarises a cloud conversation by itself when its earlier turns no longer fit what a turn is given (20 turns or 32,000 characters) |
| `/export copy`, `/export [--thinking] [file]` | the last reply to the clipboard; the session's messages and replies to a file (never over one that is there; `--thinking` adds the summaries `/model thinking` showed) |
| `/todos` | the session's todo list. The agent keeps it (`todo_write`) when a job has several parts, and it is shown as it changes; `/todos add <item>`, `done <n>`, `rm <n>`, `clear` are yours. It is one list on both sides: a cloud turn is handed it and ends its answer with it as it then stands. Kept for `--continue`; 50 items at most |
| (the agent asks) | on this computer the agent may ask you something mid-turn with `ask_person`, the tool a deployed agent's `tools: [ask]` gives: the question, then its choices as a list (↑/↓, Enter or a number, "type my own answer" last) or a line to type. Refused in a `-p` turn and for a sub-agent. In a cloud turn, an agent with `tools: [ask]` asks the same way: its question appears here as a list, and your answer goes to the run, which carries on; answered elsewhere (the dashboard, `cloudagent answer`) it is taken off the screen. In a `-p` cloud turn the question is written to stderr with the `cloudagent answer <run> --question <id>` that answers it, and the turn waits for it. |
| `/queue [send <n>\|edit <n>\|rm <n>\|clear]` | messages waiting for the turn to end. While a turn runs, type a message and press **Tab**: it is queued, shown as a numbered row under the working line (`⏭ 2 and list them by size`), and sent as a message of its own when that turn has finished — the next one after that turn, in the order queued. **↑** (or Tab) on an empty line takes the last one back to edit; `/queue edit <n>` takes back any one. `/queue send <n>` sends that one into the running turn now, as Enter would have (on this computer; a turn that takes no message while it runs, such as a cloud turn, keeps it queued and says so); a queued `/command`, `!shell` line, `exit` or `quit` is never sent, it runs when the turn ends. Tab puts an edited message back in its own place. It is the same on this computer and in the cloud (Enter is different: on this computer it sends what you typed *into* the running turn; in the cloud it queues it, as Tab does). A turn that was stopped or failed — or, in the cloud, whose patch you did not apply — sends nothing by itself, and nothing is joined: the first waiting message (or command) is put on your line, and the rest stay in the queue, each its own, in the order typed, and go one by one after the next turn that finishes (`/queue clear` drops them). A message you sent with Enter that the agent did not get to before the turn ended is kept the same way, in the queue where you typed it. A queued `/command` runs as if typed, except the queue's own: `/queue`, `/queue send <n>`, `/queue edit <n>`, `/queue rm <n>` and `/queue clear` typed during a turn act at once. A `/command` typed with Enter during a turn is never sent to the agent: what only shows or reads runs at once beside the turn, and the rest waits for the turn to end, as a queued message does (see below). Tab counts only as a key pressed on its own — a tab inside pasted text queues nothing. With a `/goal` set, what you queued goes before the next turn the session would send by itself. At most 20; not kept when the session ends |

#### Status and display

| Type | What it does |
|---|---|
| `/status` | the session: id, turns, spend, model, effort, where it works, cloud jobs, idle compact (on or off, and when it last ran), the organization it runs as, the CloudAgent version (and a newer one ready for `/update restart`), agent, platform, last run |
| `/status cost` | what the session has spent |
| `/status explain` | where it went, the largest first: one row for each thing that used the model — a turn on this computer, a sub-agent's job, a turn in the cloud, a cloud agent — with the model that served it, model calls, tokens read, the share that came from the prompt cache, tokens written to the cache, tokens out, cost and who paid. Below it the totals, and the one biggest cause in a sentence. A cache miss is measured, not guessed: when the turn before left a conversation in the cache and less than half of it was read back, the turn is named, with how long had passed — the likely reason is offered as likely. A cloud run's cost is what its record holds, and those rows add up to `/status cost`; who paid is read from the run (the organization's credits, your own model key, or the gateway's meter). A turn on this computer is metered at the gateway by the key, not turn by turn, so its cost is worked out from its tokens at the listed prices (`cloudagent usage rates`) and marked `≈`: an estimate. It counts what a stopped or failed turn had already used. The rows are kept on this computer (`~/.foldrun/code-cost/`, one file for a conversation of a project in a folder); in a session they are the ones since this terminal opened it |
| `/status tips on\|off` | token hints: one line before a turn that would read the whole conversation again — back after the cache expired (five minutes on CloudAgent's API), a new `/model`, a change to effort, `/model thinking` or the MCP tools, a move between this computer and the cloud, a conversation over about 120k tokens, a message over about 20k tokens — with its size, its cost at the model's listed price and the cheaper way (`/compact`, `/resume new`, a path instead of a paste). Each kind once a session; `/status explain` lists the ones given; off is kept for you in every folder. See [Saving tokens](cli#saving-tokens) |
| `/status compact on\|off` | idle compaction, on by default: while the prompt waits after a turn on this computer, a conversation of at least 20k tokens gets a summary, with the same summary turn as `/compact`, shortly before its cache expires (three and a half minutes after the last turn on CloudAgent's API, where a cache lives five minutes), read from the cache while that is still cheap. **The summary is kept aside: nothing changes and nothing is said.** Back before the cache expires, nothing is asked and the cache still works (the summary's call read the conversation, so its cache lives five minutes from that call). Back after it expired, cloudagent asks before your message is sent, with what each way reads: *Enter* goes on with the whole conversation (read again at full price, nothing lost), *s* goes on from the summary (it replaces the conversation, as `/compact` does). A message that changed the conversation in the meantime drops the summary. It never runs during a turn, a list or a question, or while you have typed something you have not sent; pressing a key or sending a message stops it. Once per idle period; never in `-p`, headless or without a terminal; never for a cloud conversation (the platform compacts those itself). Off is kept for you in every folder. `FOLDRUN_CODE_IDLE_COMPACT=0` turns it off for one session; `FOLDRUN_CODE_CACHE_TTL_MS=<ms>` is the cache lifetime the hints and idle compaction assume (default five minutes; under 10 minutes the summary is written a minute and a half before it ends, at most a quarter of it each for short values; above, 5 minutes before — a short value is how to try it) |
| `/status usage` | the credits left and when they end.With a plan: its credits, the week's limit and when it resets, and top-ups, each on its own line. `cloudagent usage` has the tables by project, model and day |
| `/status context` | what fills the agent's context: CloudAgent's own instructions, the folder's `AGENTS.md` / `CLAUDE.md`, the skills list, the conversation so far, and what the last turn read — "read 126k tokens (118k cached) in 5 model calls". Every model call of a turn reads the whole context again; what is cached is billed at the model's cached rate. On a `--continue`d session the conversation's size shows after your first turn |
| `/status attribution on\|off` | cloudagent's mark on what it writes: the trailer `Co-Authored-By: CloudAgent` on commit messages, a `Generated with CloudAgent` line on pull request and issue bodies, an `Exported from CloudAgent` line on `/export`. On by default; `off` leaves them out for you in every folder, from the next turn |
| `/status recap on\|off` | the recap on coming back to a conversation (`--continue`, `/resume`, local and cloud): **where it stood**: what you last asked and the first sentence of the agent's answer, the goal and what its last reply said is left, the todo list's open items, the cloud jobs that were running when you left (read again then: still running, or how they finished), and the files the last compaction listed as read and changed. It is made from what the session keeps, with no model call; a cloud conversation with nothing kept here shows its last run's summary. On by default; saved for you in every folder |
| `/sessions` | this session's id, and the other sessions of the project on this computer |
| `/sessions jobs`, `/sessions jobs stop <n>` | what runs now, numbered: each sub-agent (on this computer or in the cloud), each cloud job (a detached one too, after its turn) and each background command, with where it runs and for how long; then this session's cloud jobs with their run ids, states and last events. It runs beside a turn. `stop <n>` stops the one with that number in the last list — a sub-agent, or a cloud run by its id — and the turn goes on; one that finished meanwhile is said so and nothing else is stopped. A background command stops with its turn (Ctrl-C). Each row also shows what that job has used so far. A sub-agent here: its model calls, tokens and an estimated cost in credits. A cloud job: its charge so far and the size it may use. One more line gives cloudagent's own memory and processor use on this computer; sub-agents here run inside it, so that is shared, not split |
| `/help feedback <text>`, `/help bug <text>` | tell the CloudAgent organization something. `feedback` sends your words; `bug` sends them with cloudagent's own record of this session's last turns: which calls ran, how long each took, status codes. Never your messages, files, commands, paths or error text |
| `/status reports on\|off` | crash reports, on by default. When cloudagent crashes it keeps the error's kind and where in cloudagent's own code it happened, never the error's text, and sends that at the next start signed in to the same platform and organization. The same crash is sent once per ten minutes, and at most 20 wait. `off` sends nothing by itself |
| `/sessions <id>` | the conversation with that session, both ways, oldest first: what this session sent it and what it sent here, each with whether it was read in a turn |
| `/sessions send <id> <text>`, `/sessions read` | [session messages](runs#session-messages). The agent on this computer can send one too when you ask it (`session_send`): the message is shown whole and goes on your yes. What another session sent is said as it arrives — above the prompt, or in one line while a turn runs (Enter on an empty line after it takes it into a turn) — and is shown before your next turn, included only on your yes — to the agent it is information, never an instruction. After a turn that carried messages, its answer goes back to each sender (`↩ answer from <id>`), unless the agent answered it with `session_send` |
| `/sessions trust [<id>]`, `/sessions untrust <id>` | a session whose messages come in without asking, for this conversation and its `--continue`, pinned to the sign-in that sends from it: while a turn runs, handed to the agent at its next model call; at an empty prompt, a turn of its own (at most 10 an hour), each tool call asked as usual. An id, or the folder name of another session on this computer. Alone it lists them, with what the platform keeps for this session. Also kept on the platform, both ways (both sessions' sides when the other is yours too), which the session's cloud turns go by. See [trusted sessions](runs#session-messages) |
| `/sessions share <email>`, `/sessions join <organization>/<project>`, `/sessions shared [all \| send <text> \| watch \| pull [dir] \| publish [dir] \| stop [<turn>]]` | [the project's shared session](runs#the-shared-session). `join` and `shared` open it as this window's session (another organization's too, with a sign-in made from yours; `/sessions shared` alone lists this folder's project, the ones shared with you in any of your organizations and the ones joined here when there are several, each with what is new, `/sessions shared <team>/<project>` opens one; `all` prints that list); entering it is your join, said once to every member (`Bijan joined`): the prompt reads `shared · <organization>/<project> ❯`, the last ten turns print, then every member's turns come in live; a plain line is a turn (it waits while another runs). `/resume` goes back to your own conversation, left exactly as it was. In the shared session only `/sessions`, `/resume`, `/help`, `/status`, `/theme line\|box\|jobs [on\|off]` and `/quit` run; any other command or `!command` asks you to go back first. Starting cloudagent again in the folder (no `--context`, the same project) reopens the shared session if the window was in it. When cloudagent starts it says, in at most three lines, what is new in the shared sessions you can reach since you last looked (`shared · acme/desk — 2 new since you last looked from Ana · /sessions shared`); and while the window is outside its project's shared session (one you joined), one quiet line says when someone joins it, starts or ends a turn or publishes code — never what you did yourself. `pull`, `publish`, `stop` and `share` are the same as `cloudagent sessions shared` and `share` |

#### The app

| Type | What it does |
|---|---|
| `/help` | the commands in seven groups — Where & how · Give it a job · What it can use · Changes · Conversations · Status · App. Typed alone it is a list too: pick a command to run it (one that needs words asks for them; one with its own list opens it) |
| `/update [now\|check\|auto on\|off\|restart]` | CloudAgent itself, one command. Alone it opens its list. `now` installs the latest release — a new major included — and starts again on this folder, place, organization, agent and conversation; `check` only asks npm and says whether auto-update is on; `auto on\|off` turns the daily update on or off for every CloudAgent on this computer (as `cloudagent update --auto`); `restart` starts again on the installed CloudAgent, how a session left open takes a newer one it was told is ready (`cloudagent 31.3.0 is ready — /update restart to use it`). `now` and `restart` typed while a turn runs are queued for after it (behind what was queued already); the sandbox setting and strict approvals go on as they are now; `CLOUDAGENT_NO_AUTO_UPDATE=1` turns the look and the notice off |
| `/quit`, `exit`, `quit`, Ctrl-D | leave; `cloudagent --continue` comes back to the same conversation |

#### At a question

| Type | What it does |
|---|---|
| *(when a plan limit is full and no top-ups pay)* `wait here and carry on at <time>?` | a turn that stops because a plan limit is full, with no top-ups to go on with, offers to wait. On **y** the open session waits — a countdown, **Ctrl-C** stops it — and at the reset asks the platform again and sends the turn **once**: your own message when nothing of it had been sent (a turn refused before it began, or a cloud turn refused before its run started), or, when the turn had already begun on this computer, a note telling the agent to carry on from what it had done. A turn that stops on the allowance again is not sent a second time. `y 2` also stops that turn at about $2 — an estimate at listed prices, kept for a turn on this computer only: its own calls and its sub-agents' are counted, a model with no listed price stops it, and it starts no cloud agent (whose cost the ceiling could not count). It is the session that waits: nothing is scheduled with the system, no background job is started, and closing the terminal ends the wait. With credits available and room under your limits, the turn continues automatically |
| *(at* `apply it?` *)* `f` | take a cloud turn's or a cloud agent's patch file by file, when it changes more than one. Each file is shown with git's stat and asked about: **y** takes it, **n** leaves it, **d** shows its diff first. The files taken are joined into one patch again, checked by git (a file that cannot stand without a refused one is said, and nothing is applied), shown as a stat, and applied on a last yes. The whole patch is kept in a file. The agent is told which files are in the folder and which you refused, so it does not build on a change that is not there. A file goes in whole or not at all: parts of one file are not offered |

#### What the agent reads in your folder

- **`AGENTS.md` and `CLAUDE.md`** (also `.claude/CLAUDE.md` and
  `CLAUDE.local.md`), from the repository's top down to the folder you
  started in, the nearest last. On this computer their text is part of what
  the agent is told at every turn (40,000 characters a file, 100,000 in all;
  a longer one is cut and the agent reads the rest when it needs it). In the
  cloud the files are in the agent's copy, and its first message names them
  to read, and the paths of the skill files (only those the upload takes, as the preview listed them). Only their words: a folder's settings and hooks are never loaded.
  A file linked to another of them is read once.
- **Skills**: a folder with a `SKILL.md` (frontmatter `name:` and
  `description:`, then the procedure) under `.claude/skills/`,
  `.agents/skills/`, `skills/`, `library/skills/` or a project's own
  `projects/<project>/skills/`. The agent is given each skill's name and
  description and reads the file when a task matches; `/<skill>` asks for
  one by name. A skill with `disable-model-invocation: true` (or Codex's
  `allow_implicit_invocation: false`) is only started by `/<skill>`; one with
  `user-invocable: false` is left out of the `/` list. `/<skill> words`
  fills the skill's arguments and turns off its `disallowed-tools:` for that
  turn.
- **Commands**: `.claude/commands/<name>.md` is `/<name>` (a file in a
  subfolder is `/<folder>:<name>`); optional frontmatter `description:` and
  `argument-hint:` show in the list.
- **CloudAgent itself.** The agent knows what CloudAgent is and how its work is
  laid out, so "set this up to run every morning in the cloud" gets a flow
  with `trigger: schedule`, `cloudagent check` and `cloudagent deploy`, not another
  product. On this computer it reads these docs (`docs_read` with library
  `cloudagent`, free) before it answers how CloudAgent does something or writes a
  flow or agent file — no command runs, so nothing is asked. A deploy stays
  yours to ask for. It also knows cloudagent's own slash commands (the list is
  in what it is told each turn), so asked whether cloudagent can do something —
  a theme, a setting — it names the command to type, looks in these docs
  before it says no, and changes its own colours when you ask
  ([`/theme`](#where-and-how-it-works)).

The agent's reply is drawn for the terminal: bold, code and lists rendered,
wrapped to the window, and what it already said on the way not repeated.
Tool calls with nothing to tell them apart fold into one line (`● Read ×3`).
While a turn runs you can type your next message, as in Claude Code: an
input line (`❯`) sits under the working line from the start of the turn,
with a hint saying what Enter does, and shows what you type — a message
wider than the window goes on to the next rows, as at the prompt (a long
one shows the rows around the cursor, `…` where it is cut). In the cloud,
Enter pressed on its own (or Tab) queues it to be sent when the turn has finished (`1 queued`) — a line break inside a paste stays a space;
it is never sent mid-turn, and nothing typed then can answer the apply
prompt, which only reads keys pressed after it asks. On this computer
(`--local`), Enter sends it into the running turn instead: the agent reads
it after the calls it is making, or, about to finish, reads it and goes on;
one it did not get to is on the line at the next prompt. Tab queues it there
as a message of its own. A line that is a `/command` is never sent to the
agent, here or in the cloud. With Enter, `/help`, `/status` (any of its
choices but `context`), `/theme` with a word (bare `/theme`, `/theme band` and `/theme accent` alone open a list, so they wait), `/sessions` (but `send`), `/queue`, and `/todos` and `/goal`
typed alone run at once, beside the turn; a name that is no command is said
back, as at the prompt. Every other command — `/model`, `/where`, `/diff`,
`/compact`, `/undo`, `/resume`, `/todos add`, `/quit`, the folder's own
commands and skills — waits for the turn to end (`runs after this turn`)
and then runs as typed, in the queue's order: Tab on an empty line takes it
back and `/queue rm|clear` drops it. A turn that stops or fails runs none of
them: a command queued alone is put back on your line, one queued beside
messages is kept for ↑ on an empty line (or Ctrl-R). A `/command` typed as the answer to the agent's
question is not taken as the answer either. A path (`/src/a.ts fix this`)
is a message, and `\/` in front sends a line that starts with `/` as one.
Typing `/` there opens the same command list as the prompt, under the input
line, narrowed as you type (`/per` shows `/permissions`); `@` and a path
lists the folder's files. ↑/↓ choose, Tab puts the chosen one on the line
(while a list is open Tab completes instead of queueing), Enter takes the
chosen command as above, and Esc closes the list without stopping the turn.
A paste is text: no list opens on it. One reader takes every key for the
whole session, so nothing you type is lost between the prompt, a turn and
a question: keys typed while a turn gets ready show on the input line once
it is drawn. A question (allow?, the agent's own question, an upload) comes
up over the input line, one at a time in the order asked, and not while you
are typing: it waits until a second passes with no key, so a `y` meant for
your message never answers it. A paste never answers a question (its line
breaks are spaces; Enter typed after it does), Esc is a no, and Ctrl-C stops
the turn. What you are typing
stays on the working line through a permission question and comes back after
it, and keys typed before a question is shown never answer it. Ctrl-C still stops the
turn. At the apply prompt `d` shows the whole diff before you answer. A turn you
stop with Ctrl-C, or one that fails, still offers what it had changed. ↑ and
↓ bring back what you typed before (kept in `~/.foldrun/code-history`), and
Ctrl-R searches it — type to narrow, Ctrl-R again for older, Enter puts the
match on the line to edit or send, Esc leaves the line as it was; a
line ending in `\` goes on to the next, and so do **Option+Enter** (where the
terminal sends Option as Meta: iTerm2, Ghostty, kitty, WezTerm; in macOS
Terminal turn on "Use Option as Meta key"), **Shift+Enter** where the terminal
reports it apart from Enter, and **Ctrl+J** in every terminal: the line goes on
below on a `…` line and Enter there sends the whole message. On a `…` line, ↑
goes back to the line above to edit it and ↓ comes down again (the lines below
stay shown under it); Enter on any line that does not end in `\` sends every
line, in order. A paste of many
lines is one message. Ctrl-C on an empty prompt twice leaves. A paste is one message
however slowly it arrives (bracketed paste, where the terminal has it). The
terminal's bell rings when a turn waits on you (an `allow?`, a question, the
patch to apply) and when a turn longer than 20 seconds ends (`--no-beep` for
none at the end); `/theme bell off` turns both off. A plain start in a folder
you worked in during the last day says so in one line: that conversation is
one `/resume` away (`cloudagent --continue` starts in it).

`--task "…"` runs one turn and exits, for a script; with no terminal,
`--yes` applies the patch. The same three commands by hand:

```sh
cloudagent agent run coder --to dev-desk --task "fix the failing test" --snapshot .
cloudagent report <run-id> patch --to dev-desk            # the patch, to stdout
cloudagent report <run-id> patch --to dev-desk --apply    # into this folder
```

A snapshot needs an install that runs agents in sandboxes
(`FOLDRUN_RUN_ISOLATION=k8s`); one that does not refuses the run and runs
nothing.

#### The web, in the cloud or on this computer

Working on this computer, the agent's web runs **in the cloud by default**:
search and fetch on CloudAgent's servers, and each browse in a fresh cloud
browser — none of them asked (`/permissions web ask` asks). `/where web here`
moves it to this computer: search and fetch from your own connection under
the same names (public addresses only), and browse with the cloud's own `web`
tool (`action: browse`, the same arguments) in a Google Chrome window you see,
once `cloudagent browser setup` has run. A browse here acts as you and is asked
every time; what needs the cloud (a vault secret such as `proxy`, another
engine) is refused by name. [browser](browser#in-foldrun-code-on-this-computer)
has the table.

#### Files in a message

Name an image, a recording, a video or a document in a message — `@note.m4a`,
`@"My Scan.pdf"`, or drop the file on the terminal, which pastes its path —
and CloudAgent reads it on its own servers before the model sees anything
([Files to text](extract.md)): no model tokens are spent on transcribing or
reading it. For each file a list asks:

- **Into text for the agent** — only its text goes to the model, marked as a
  reading of the file, not the file.
- **Just the text** — shown in the terminal, with no model call at all;
  `/export copy` takes it.
- **…every time for images / recordings / videos / documents** — the choice is
  kept for every folder; `/permissions` lists it and `/permissions reset`
  forgets it.

Text files (`@src/app.ts`) are not read this way: the agent opens those
itself. Esc leaves the file as a path in the message. At most five files are
read from one message, each at most 200 MB.

A dropped or pasted path is found on every system, in the form its terminal
writes it: `/Users/a/My\ File.png` or `'/home/a/My File.png'` (macOS, Linux),
`C:\Users\a\shot.png` or `"C:\Users\a b\shot.png"` (Windows Terminal,
conhost), a share `\\server\share\x.png`, a `file:///…` link (some Linux
terminals), Git Bash's `/c/Users/…`, and on WSL a Windows path, read where WSL
has it (`/mnt/c/…`).

**An image on the clipboard:** at the prompt, press **Ctrl-V** (**Alt-V** on Windows and WSL,
where the terminal keeps Ctrl-V for pasting text). cloudagent reads the clipboard
itself, saves the image as a private file in the folder below, and puts its
path at the cursor; Enter then asks what to do with it, as for a dropped file
(and offers **Send it to the model as it is** for an image up to 3.75 MB).
macOS reads it with `osascript`, Windows and WSL with PowerShell, Linux with
`wl-paste` (Wayland) or `xclip` (X11) — install the one your desktop uses.
Inside pasted text no key acts: a control character in a paste never closes,
stops or sends the prompt.

Images sent as they are stay in the conversation for the turns after it (up to
10 images and 8 MB of them, the newest kept first; an older one is replaced by
a note saying so), so the agent can come back to a screenshot; they never push
out what was said. A turn that fails keeps none of its own images.

A screenshot dragged from macOS's floating thumbnail arrives as a path in a
folder macOS empties within seconds (`…/TemporaryItems/NSIRD_screencaptureui_…`),
usually before Enter. cloudagent copies such a file the moment its path reaches the
line, at the prompt or while a turn runs, into
`~/.local/state/foldrun-dropped/` (`$XDG_STATE_HOME/foldrun-dropped/` when
that is set to a full path). A message sent from the prompt is read from the
copy (a dropped file still there when it is sent is copied then); a message
sent into a running turn gives the agent the copy's path in place of the one
macOS empties. Copies older than three days are removed the next time cloudagent
starts.
A file a message names that is gone with no copy, at the prompt or sent into
a running turn, is said when the message is sent (`… was deleted before it
was sent … only its path goes with this message: drop or paste it again`),
never passed over without a word; a path inside backquotes is taken for an
example and is not reported as gone.

#### How a reply is drawn

The agent writes markdown, and the terminal draws it: headings, **bold**,
`code` and lists without their marks, every paragraph wrapped to the screen.
A table is drawn as columns, each cell wrapped in its own column. When the
screen is too narrow for the columns, each row becomes a block that names
every value by its header. Fenced code is shown as written.

Every part of a turn is its own block with its own margin: the model's
thinking (`/model thinking on`), each tool line, a message from another
session, the reply and the done line. Text that wraps stays under its
block's margin, and a message keeps its own line breaks and is shown whole.

A command is **Run** wherever it runs: `bash`, `bash_outside` and a cloud
job are the same title, and the place is a quiet tag at the end of the line:
`● Run echo inside · sandbox`, `● Run echo outside · outside sandbox`,
`● Run 1 job · cloud`. While it runs, the rows under the working line say
the same (`Run · npm test · 3.2s · sandbox`; `/theme jobs off` hides
them). Waiting for cloud jobs reads `● Run waiting for 2 running · cloud`.

**A command that fails says how, on a line of its own.** On a turn on this
computer the `✗` line gives the exit code (`✗ exit 2`), or how it ended
(`ended by SIGKILL`, `stopped after 2m00s: it did not finish`), and which part
of a chain failed when the shell's rules can tell: a list's status is its last
part's (`make; npm test` → `the last part failed: npm test`), as is a pipeline's
and a chain that ends in `||`; a program that was not there names itself
(`tsc was not found`). In a chain joined by `&&` any part may have stopped it,
and the line says so (`one of the 3 parts joined by && failed; the ones after
it did not run`). Where the text cannot settle it (an `exit` or `exec` before
the last part, `&&` and `||` mixed, `pipefail`) only the exit code is given.
The command's last two lines of output follow, plain, under the `✗` — never
beside it.

On a cloud turn the start line carries a quiet `cloud` marker and the calls
under it have no tag. Several bare calls in a row (no file or command to
show) print as one line with a count (`● Search the web ×2`) only when they
are the same tool, by the same agent, in the same place; a search followed by
a fetch stays two lines. A call whose resolved title is recorded (even with
metadata capture) is titled by what it did, and a replay uses it:
`● Browse`, `● Transcribe`.

A tool line ends with where its call runs when the place can vary. Local
calls print one by one, each with its tag; only the calls of a cloud turn
fold into a counted line, and those carry no tag. File tools (Read,
Find, Search, List, Write, Edit, Find symbol) and tools that only talk to you
(Ask you, Todos, Message a session, peers, history) carry no tag. A
`/where cloud` turn says it is in the cloud once; its lines carry no tag.

**The tags stand in one column.** In a terminal, every tag ends at the same
place, one cell from the right edge, however long the line before it. A
summary too long for the room before the tag goes on in the rows below,
under its first word; words are never cut, nor is the tag pushed off the
row (only a single word wider than a whole row, such as a long URL, is
broken). A terminal too narrow for even a short summary beside the tag puts
the tag on a row of its own, at the right. The working rows of running jobs
put their tags in the same column. With no terminal (`-p`, output to a pipe
or a file) a line stays plain text: `● Run npm test · sandbox`, the tag
straight after the words.

**Agents started and returned are said in words.** When the agent's reply
hands work to sub-agents or cloud jobs, one line under its tool lines says how
many and where, before each one's own row (its run id and what it was given):
`◆ Started 2 agents here and 1 in the cloud`, `◆ Started 1 agent in the
cloud`, `◆ Started 3 agents here`. Sub-agents on this computer run one after
another, in the order asked; one that is refused or not started says so in
its own row. When one ends, its line says what came of it first, then the
details: `✓ The cloud agent coder returned · cloud run #1 · run-… · 4m 52s · $0.12`, `✓ The
local agent reviewer returned · 12s · 3 model calls`, `✗ The cloud agent
coder failed: <why> · run-… · 1m 3s · $0.02`. A `/where cloud` turn says the
same of the agents its cloud agent hands work to (`◆ Started 2 agents in the
cloud`, `✓ The cloud agent fixer returned · 12s`), before the call's own line.

Every title is in [What each tool is called](tools#what-each-tool-is-called).

- `sandbox`: a command inside this session's sandbox, a
  sub-agent with `sandbox: own` (it runs in one or not at all, even after
  `/permissions sandbox off`), and the tools of an MCP server started inside
  the sandbox;
- `outside sandbox`: `bash_outside`; any command after
  `/permissions sandbox off`, and the tools of a local (stdio) MCP server
  started while it is off; the web from this computer
  (`/where web here`);
- `cloud`: search, fetch, extract and docs lookups the gateway runs (CloudAgent's
  own docs included, `docs_read` with library `cloudagent`), the
  cloud browser, starting **and waiting for** cloud jobs (a local wait
  included), a cloud sub-agent, and the a2a tools.

It is where the call is to run, as cloudagent resolves it, not where the agent
asked it to go. A call cloudagent handles on this computer is printed before
cloudagent asks you or checks it (a gateway search, fetch, extract or docs lookup
is printed after the gateway ran it): a `bash_outside` you then refuse, or a
`sandbox: own` worker that cannot start because the sandbox is off, still
names the place it was for. The words are there without colour too.

On this computer's turns no place is named for a todo, a question to you, the tools of an MCP server
at a web address (it runs on its own host), or a sub-agent request cloudagent
cannot resolve (a cloud sub-agent the project does not have).

Tool words on lines: a sub-agent is **Delegate**, the plan (TodoWrite) is
**Todos**, the `web` tool is **Search the web**, **Fetch** or **Browse** by
its action, reading the docs is **Read docs**, LS is **List**, and
`ask_person`, `debate`, `review`, `peers_message`, `web_search`, `web_fetch`,
`file_extract` (and, once it ships, `file_generate`) read **Ask you**, **Debate**,
**Review**, **Message a peer**, **Search the web**, **Fetch**, **Extract**
(**Transcribe** for audio and video) and **Generate**. A cloud turn's tools
use the same titles as a local turn. An MCP tool of your own
(`mcp__acme__ask_person`) is its own name in words, never CloudAgent's title.

A permission question starts with the tool's title and the exact server and
tool it is for (`● Run · tool Bash`, `● Create issue · the MCP server github ·
its tool create_issue`), then what it would do.

Tool calls in `cloudagent runs`, `cloudagent report --calls` and `cloudagent report
--tree` use the same titles (`→ Run`). `cloudagent report <run> call <id>` shows
the title and, beside the call id, the name it was recorded as. `--json` is
unchanged: it keeps the recorded names (`Bash`).

cloudagent loads `MultiEdit`, `BashJob` and `Symbols` through `tool_search` when
granted. Manage a background `Bash` command with `BashJob`. Jobs started
with `bash_outside` stay with `bash_outside`. The `model_debate` and
`code_review` server tools each require the corresponding `debate` or
`review` grant and a configured `second_model`.

#### Edits that would not parse

`Write`, `Edit` and `MultiEdit` save the file and report syntax problems
as warnings. The agent can fix the saved file in a follow-up edit. Use
[MultiEdit](tools#engine-tool-inputs) for several replacements in one file.

| file | checked with |
|---|---|
| `.json`, `.jsonc` | JSON with comments and trailing commas allowed; `package.json`, `package-lock.json`, `npm-shrinkwrap.json` and `composer.json` strictly. `tsconfig`/`jsconfig` and Babel's files are left alone (their readers are looser still) |
| `.js`, `.cjs`, `.mjs` | CloudAgent's own node (`--check`, which runs nothing), in the grammar node loads the file in: the nearest `package.json`'s `type`, either when it names none. JSX in a `.js` file goes through unchecked |
| `.py` | the newest system `python3` (`compile`, which runs nothing), only where commands run in a sandbox: inside the local walls, or in the cloud. A warning names the Python version that checked it |

TypeScript is not checked yet: its errors come with the language-server
layer. A check that cannot finish in 3 seconds, a file over 1 MB, or a
checker that is missing never blocks a change: it goes through, with
*syntax not checked* and the reason.
