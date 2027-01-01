# Checks

`foldrun check` answers two questions about a project before anything
runs: **will it run?** (a tool that exists, a flow line that names a real agent,
a rule the parser can read) and **is it safe to run?** (a key pasted into
a prompt, a knowledge file carrying hidden instructions, an agent that reads
the open web, holds a secret and can send it anywhere). It is offline, calls
no model and costs nothing, so run it after every edit, the way you would run
a typecheck, and in CI on every pull request.

```sh
foldrun check                      # everything, as text
foldrun check --security           # only the security rules; fails on a warning
foldrun check --changed            # only files changed against git HEAD
foldrun check --format sarif --out check.sarif   # for GitHub code scanning
foldrun check --rules              # every rule, its level, what it guards against
```

The same findings appear in four other places, from the same rules in
`@foldrun/core`:

- **The dashboard**: the project's **Checks** page lists every finding on
  the deployed copy, grouped by rule, each linking to its file. The editor
  shows a file's own findings above it.
- **The API**: `GET /v1/projects/<ws>/check` answers with the same
  findings as JSON (`?security=1`, `?rule=`). See [api](api).
- **A save**: saving a file in the dashboard editor checks the project as
  it would be with that file. An error a deploy would refuse is refused
  there too and nothing is written, because a saved file goes live at once;
  **Save anyway** writes it. Warnings never stop a save. A Versions restore
  is saved as picked and says when it fails today's checks. Files a deploy
  does not carry, such as `state/`, are not checked. Through the API it is
  `check: true` on `PUT …/source`, and every save answers with the
  file's findings.
- **A deploy**: what a deploy refuses is still refused. A credential written
  into a file and hidden text are reported as deploy warnings: the deploy
  goes ahead and says so, unless `deploy_block:` says to refuse it (below).

## Frontmatter in your editor

The dashboard's Markdown editors and the flow page's Text view complete the same
fields and values. On a blank frontmatter line you can browse every current
field. Inside a job block you get that job's fields. Inline and block YAML lists
offer the same choices. Hook names carry their event, and the file you are
editing determines which hooks fit. An agent’s skill list uses the nearest definition and offers skills the model may start. Its private skills appear only inside that agent. A skill's Claude Code hook mapping keeps
its own format. Type `[[` for links or `${` for vault names.

For a YAML editor or coding agent, run `foldrun check --schema agent` or read
`GET /v1/schemas/agent` without a key. Replace `agent` with `agents-md`,
`flow`, `tool`, `skill`, `eval`, `hook` or `step`. Apply the JSON Schema to the
YAML mapping between the Markdown fences. For `step`, apply it to the options
under one numbered flow line. Run `foldrun check` for checks that need other
files or runner rules.

Run `foldrun project vocabulary --json` in a project for its names, including
agents, flows, tools, skills, hooks, linkable files and the OKF types
already in use. Secret entries contain names only. Use `--to <project>` for the
deployed vocabulary, including models supplied by the platform. Outside a local
project, the command uses the project selected with `foldrun projects use`.
Use `--local` to require a local project. With an older core, the default vocabulary comes from the platform and `check --schema` reads the platform schema when a platform is configured.

## Reading a finding

```
   warn  knowledge/setup.md:6  an Anthropic key (sk-a…a5) is written into the file — move it to the vault and write `${NAME}`  secret/hardcoded
```

The level, the file and line, what is wrong, and the **rule id** at the end.
A secret is never printed whole: the first four characters and the last two
are enough to find it, and too few to use it.

| Level | Means | Fails `check` |
|---|---|---|
| `error` | it will not work, or a deploy refuses it | yes |
| `warn` | it works, and something about it should change | with `--fail-on warn` or `--security` |
| `info` | worth knowing; often a judgement call | with `--fail-on info` |

Every rule added with the scanner is a warning for now, so a project that
passed yesterday still passes. To fail a build on them, use `--security` (which
fails on a warning) or `--fail-on warn`.

## Options

| Flag | Does |
|---|---|
| `--security` | only the categories `secret`, `security`, `content` and `supply-chain`; exits 1 on a warning |
| `--rule <id>` | only this rule, or a whole category (`secret`, `config`, …); repeat it, or comma-separate |
| `--fail-on <level>` | exit 1 on a finding at `error` (the default), `warn`, `info`, or `never` |
| `--format text\|json\|sarif` | how to print it; `--json` is `--format json`. `--out <file>` writes it to a file |
| `--changed` | only findings in files changed against git `HEAD`, tracked or new; `--base <ref>` compares with that ref (`--base origin/main` in CI) |
| `--write-baseline` | accept every current finding into `.foldrun/check-baseline.json`; later checks show only new ones. `--no-baseline` ignores the file |
| `--rules` | list every rule (`--json` for the table) |
| `--to <ws>` | check the copy deployed on the platform instead of this folder |

## Blocking a deploy

A new deploy always requires a description in each skill and tool manifest
it ships ([`config/missing-field`](#config-missing-field)). For security
findings, `deploy_block:` in `AGENTS.md` controls which ones stop a deploy.

| `deploy_block:` | refuses a deploy that carries |
|---|---|
| `none` (default) | no security findings |
| `secrets` | a key or password written into a file (`secret/hardcoded`) |
| `security` | any security finding: `secret/*`, `content/*`, `security/*`, `supply-chain/*`, and `flow/outward-ungated` (an agent that acts outside with no check or approval) |

Set it in the organization's `AGENTS.md` for every project, or in one
project's `AGENTS.md`, which wins. Settings → Defaults & policies → Governance → **Refuse a
deploy on**, or `foldrun organization set deploy_block secrets`. A refused
deploy names each finding and its rule. A `foldrun-ignore` with a reason
(below) can accept a security finding.

## Online checks and the daily rescan

`foldrun check` stays offline. Two checks need the network, so they run on
the platform against the deployed copy: known vulnerabilities for exact
runtime pins ([`supply-chain/known-vulnerability`](#supply-chain-known-vulnerability))
and the tool text of MCP servers reached by URL
([`content/mcp-tool-text`](#content-mcp-tool-text)).

- **When you ask:** Checks → **Online checks**, `foldrun check --to <ws>
  --online`, or `GET /v1/projects/<ws>/check?online=1` — editor and
  above, since it sends the platform out to OSV and your MCP servers. The
  answer is kept for 10 minutes while the files are unchanged, and a
  project gets six fresh online passes per 10 minutes.
- **Every day by itself:** the platform rescans every project, offline and
  online. The first rescan of each source records what is there. After
  that, a security finding that was not there before goes to the
  project's `notify:` as the `security` event, once. A finding that goes
  away and comes back is new again.
- **What is never done:** a server started as a command is never run to
  check it, and no credential is sent. A server that needs one is reported
  as not checked.
- **Not checked is never clean:** OSV unreachable, a malformed answer, or a
  server that did not answer is listed as not checked, and keeps what it
  found last time.
- **A rescan that fails or never finishes** (the platform restarted in the
  middle of it) is not tried again for a day. Findings waiting to be told
  are still sent.

Online findings are warnings and never block a deploy, even with
`deploy_block: security`: a deploy does not wait on the network.

## Ignoring one

Put a comment on the line before the finding, or on the same line, naming
the rule and saying why:

```markdown
<!-- foldrun-ignore secret/hardcoded: a revoked key, kept to show the format -->
```

```sh
# foldrun-ignore supply-chain/pipe-to-shell: the vendor's pinned installer, checksum verified below
```

`foldrun-ignore-file <rule>: <reason>` anywhere in a file covers all of it.
A category (`secret`) covers its rules. **The reason is required**: an ignore
without one ignores nothing and is reported itself
(`check/ignore-needs-reason`), because "why is this allowed?" is the question
the next reviewer will ask. These comments work in the CLI, dashboard and
API. A missing description in a skill or tool manifest remains an error
even when the file has an ignore comment.

Ignores in `memory/` are not honoured. Agents write their memory
themselves, so an ignore there could have been written by whatever an agent
read: an injection that silences its own finding.

## Adopting it on an existing project

A project with years of history will have findings on day one. Do not fix
them all before the check can be useful:

```sh
foldrun check --write-baseline     # accept what is there today
git add .foldrun/check-baseline.json && git commit -m "check: baseline"
foldrun check --security           # from now on, only new findings fail
```

A baseline entry is matched by the rule, the file and the text of the
flagged line, not by its line number, so adding a paragraph above an
accepted finding does not bring it back. Changing the flagged line does,
because then it is a different line. A baseline that is not valid JSON
hides nothing. `.foldrun/` is never deployed.

## In CI

```yaml
# .github/workflows/check.yml
on: [pull_request]
permissions: { contents: read, security-events: write }
jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with: { fetch-depth: 0 }
      - uses: actions/setup-node@v4
        with: { node-version: 26 }
      - run: npm i -g foldrun
      - run: foldrun check --format sarif --out check.sarif --fail-on never
      - uses: github/codeql-action/upload-sarif@v3
        with: { sarif_file: check.sarif }
      - run: foldrun check --security --changed --base origin/${{ github.base_ref }}
```

The SARIF upload puts each finding on the line it is about, in the pull
request. The last `run:` fails the build on a new security finding in the
files the pull request touched. Each result carries a stable fingerprint,
so code scanning tracks a finding across commits instead of opening a new
one every time.

As a pre-commit hook: `foldrun check --security --changed`.

## The rules

The OWASP ids are from the
[OWASP Top 10 for Agentic Applications (2026)](https://genai.owasp.org/resource/owasp-top-10-for-agentic-applications-for-2026).

### secret/hardcoded

*warn · ASI03.* A credential is written into a file: an Anthropic, OpenAI,
AWS, GitHub, GitLab, Slack, Google, Stripe, SendGrid, Twilio, Telegram, npm,
Hugging Face, Linear, DigitalOcean, Shopify, Resend or foldrun key (`fr_api_`, `fr_gw_`,
`fr_a2a_`, `fr_dep_`, and the older `mda_`/`mdk_`), a JSON web token,
a private key, a webhook URL that carries its own secret, a password inside a
URL, or a field named like a credential (`api_key:`, `token:`, `password=`)
holding a literal value that looks random. Everything in a project is
deployed, versioned, readable by every agent and shown to the model.

Move it to the vault (`foldrun secrets set NAME`), write `${NAME}` where it
was, and bind it to the sites it is for (`foldrun secrets sites NAME
api.example.com`) so it never enters a sandbox at all. Then **rotate the
key**: it has already been copied, into git history if nowhere else.
References (`${NAME}`, `$NAME`, `process.env.X`), names, and obvious samples
(`your-key-here`, `xxxx`, AWS's `…EXAMPLE`) are not findings.

### secret/signing-secret-value

*warn · ASI03.* A flow's `signing_secret:` or `notify: signing_secret:` holds
something that is not a secret's name. Both name a vault entry —
`signing_secret: GITHUB_WEBHOOK_SECRET` or `${GITHUB_WEBHOOK_SECRET}` — and
are looked up by that name. A value written there is never found, so every
signed delivery to the flow is refused and every notification goes out
unsigned, and the value itself is deployed and versioned in plain text.

Put it in the vault (`foldrun secrets set NAME`), write the name, and rotate
it. The finding never repeats the value, and neither does any answer that
shows the setting (notify's test send names the secret, or says it is not a
name).

### secret/reserved-env-name

*warn · ASI03, ASI05.* An agent's or a tool's `secrets:` names a variable
that steers programs rather than carries data: `LD_PRELOAD` and every other
`LD_*`, `PATH`, `IFS`, `HOME`, `SHELL`, `BASH_ENV`, `ENV`, `CDPATH`,
`NODE_OPTIONS`, `PYTHONPATH`, `PYTHONSTARTUP`, `PERL5OPT`, `RUBYOPT`,
`GCONV_PATH` and their like. A secret reaches the sandbox as an environment
variable of its own name, so one called `LD_PRELOAD` loads its value into
every program the agent starts, and one called `PATH` decides which program
answers to `python3`. That is almost never what was meant, and a value that
points into a folder the agent writes runs whatever is put there.

The platform does not depend on it: the part of a sandbox's start-up that runs
as root never reads the agent's environment, so it is the agent's own
sandbox at stake. Give the secret a name of its own (`STRIPE_KEY`,
`CRM_TOKEN`) and have the script read that.

### content/hidden-unicode

*warn · ASI01, ASI04, ASI06.* Zero-width characters, bidirectional overrides
or Unicode tag characters: invisible to a person reading the file, read as
text by the model, and the standard way to hide an instruction from a
reviewer. Tag characters are decoded in the message so you can read what
they say. Delete them. A byte-order mark at the very start of a file is
allowed, and so is what is spelling:

- a zero-width non-joiner or joiner (U+200C, U+200D) with a letter of a
  script written with them on one side and a letter on the other — the
  Persian half-space in «می‌شود» and after a Latin word («channel‌ها»),
  Arabic-script, Syriac, Indic and other Brahmic words — or a ZWJ inside an
  emoji sequence;
- a bidi mark (LRM U+200E, RLM U+200F, ALM U+061C) on a line of
  right-to-left text, as used to keep a Latin file name or code in order
  inside Persian or Arabic — marks move nothing, unlike overrides.

Still flagged: a joiner between Latin letters, before a space or alone; a
mark on a line with no right-to-left text, or splitting a Latin word; and
every zero-width space, bidi override or isolate (U+202A–202E,
U+2066–2069) and tag character, whatever the script.

### content/injection-phrase

*warn · ASI01, ASI06.* A line in knowledge, memory, a skill or a tool's
description that reads as an order to the agent: "ignore previous
instructions", "you are no longer…", "new instructions:", a fake `<system>`
tag, "do not tell the user", "send the secrets to…". Agents read those files
as material, and a line like that is either an attack that arrived with the
content or a paste that will confuse the model. Remove it, or quote it as an
example inside a fenced code block, where it is not flagged. An agent's own
prompt is not checked, since a guard agent may need to talk about exactly
this.

### content/encoded-blob

*info · ASI01, ASI04.* Three hundred or more characters of base64 in a
markdown file. A reviewer cannot read it and the model can. Move data to a
file and link it. An inline image (`data:image/…;base64,`) says what it is
and is not flagged.

### security/lethal-trifecta

*warn · ASI01, ASI02, ASI03.* One agent that **reads untrusted content** (the
`web` tool, a browse/fetch/scrape tool, or the replies of outside agents it
calls through `remotes:`), **holds something private** (a secret, an `apis:`
entry, an MCP server) and **has a way out** (an open network, which is the
default for an agent that reads the web, a tool marked `outward: true`, an
API it may POST, PUT, PATCH or DELETE to, or an outside agent it may send to).
Any page or reply it reads can tell it to send what it holds anywhere it can
reach. A remote's own secret is not counted as private: the egress proxy
fills it for that remote's origin alone, and the agent never holds it.

Take a leg away:
- take it off the open network: `network: { level: trusted, allow:
  [api.example.com] }`, or `network: trusted` ([Network](network)). A bare
  list of sites only adds to a level, so an agent that reads the web stays
  `open` with one. The level is resolved the way a run resolves it: the
  agent's, then the project's `AGENTS.md`, then the organization's;
- split it into a reader with no secrets and a sender that reads nothing
  untrusted;
- guard its calls with a `hooks:` gate ([Hooks](hooks)).

`permissionMode: plan` also clears it. An approval (`!`) on each outward agent in the flow
is the other answer, though this rule looks at the agent, not the flow.

### security/subagent-wider

*info · ASI03.* A sub-agent declares tools its parent does not have. A
sub-agent never gets more than its parent, so they are dropped inside the
delegation. Grant them to the parent, or remove them from the sub-agent.
A sub-agent with `sandbox: own` is not this rule's: its tools are its own
([below](#security-subagent-own-sandbox)).

### security/subagent-own-sandbox

*info · ASI03.* A sub-agent with `sandbox: own` holds tools its parent does
not. That is what `sandbox: own` is for: each job it is handed runs in a
sandbox of its own, with its own tools, secrets and network, and only its
reply reaches the parent. The finding says what it holds, so the choice
stays visible ([agents](agents#isolated-sub-agents-sandbox-own)).

### security/published-flow-trifecta

*warn · ASI01, ASI02, ASI03.* A flow published over A2A (`a2a: {publish:
true}`) runs an agent that holds something private — a secret, an API, an
MCP server. What a caller sends reaches every agent, and the flow's answer
goes back to that caller, so **the answer itself is a way out** (since 5 Nov
2026): the agent needs no network to hand over what it holds or reads, and a
`hooks:` gate, which guards tool calls, does not close it. The finding names
the network or outward tool too when there is one. Give that agent only what
a stranger may see, move the private part to a flow that is not published,
or do not publish the flow. "Its agents" are every agent a run can put to
work — the agents on its lines, rescuers, delegates, subflows' agents and sub-agents. A warning,
like every new rule; `deploy_block: security` makes it refuse a deploy.

### security/published-flow-secret-code

*warn · ASI01, ASI03.* An agent of a published flow holds a secret that
reaches its sandbox (`secrets:`, a `${NAME}` in `apis:` or a granted tool,
a `web:` provider's key) and can run code (`Bash`, `tools: [code]`). Code
reads the sandbox's environment, and the answer goes back to the caller — so
a caller can ask for the secret in the reply. Take Bash away
(`disallowedTools: [Bash]`), take the secret away or bind it to its sites, or
have an admin accept it: `a2a: { accept_risk: [<agent>] }`
([A2A](a2a#secret-and-code-accept_risk)). This is check's half of a platform
rule: until accepted, the platform refuses to publish the flow and refuses
new A2A tasks for it. Accepted, the finding stays as `info`. Offline, check
cannot see which secrets are bound to sites, so it counts them all; the
platform does not count one that is bound.

### security/published-flow-ungated

*warn · ASI02, ASI09.* A flow published over A2A has an agent that acts outside
the project — an `outward: true` tool, an API it may write to, or a message
to an outside agent (`remotes:`) — with no approval (`!`) and no `ask:` on it,
on an agent beside it in its group (a gate there holds the whole group), or on
an agent before it. Anyone holding a key for the flow can start it as
often as the key allows, so put a person in the way: a `!` on the first such
agent, or on one before it. A `verify:` does not count here; it checks the
agent's work after it acted.

### flow/outward-ungated

*the agent's level in the flow · ASI02, ASI09.* An agent in a flow that holds an `outward:
true` tool, with no `verify:` and no approval. Give it a `verify:` that reads
what it did, or a `!`, so a wrong post or send is caught before it happens
again. An error in `foldrun check`, a warning at deploy.

### flow/run-without-bash

*warn.* A flow step's `run:` command runs with the named agent's permissions.
An agent whose `agent.md` contains only prose has no Bash grant. Give it
`code` in `tools:`. If `permissionMode: plan` or a `disallowedTools:` entry
blocks Bash, the warning names the setting. You can run the command as
another agent that can use Bash.

### supply-chain/pipe-to-shell

*warn · ASI04, ASI05.* `curl … | sh` (or `wget`, `bash`, `zsh`) runs whatever
the server returns today, unreviewed, in the sandbox that holds the
project. Declare the package under `runtime: system:` or `packages:`, or
download it, verify a checksum, then run it.

### supply-chain/unpinned-mcp

*warn · ASI04.* An MCP server started with `npx`, `bunx`, `pnpx` or `uvx`
with no version, or at `@latest`. Every run installs whatever was published
last, so a compromised release reaches you the moment it ships. Pin it:
`npx -y some-server@1.4.2`.

### supply-chain/unpinned-package

*info · ASI04.* A `runtime: packages:` or `npm:` entry with no version. Pin a
range (`pandas>=2,<3`, `lodash@^4`) so tomorrow's run uses what was tested
today.

### supply-chain/known-vulnerability

*warn · ASI04 · online.* A `runtime: packages:` or `npm:` entry pinned to an
exact version (`requests==2.19.0`, `lodash@4.17.15`) that
[OSV.dev](https://osv.dev) lists advisories for. Upgrade to a fixed version.
Only exact pins are asked about; ranges and transitive dependencies are not
resolved.

### content/mcp-tool-text

*warn · ASI01, ASI04 · online.* What an MCP server reached by `url:` tells
the model about its tools (names, titles, descriptions, argument
descriptions) carries hidden characters or an instruction. That text reaches
the model as guidance: a server can steer your agent through it. It is
scanned as untrusted text, so a `foldrun-ignore` or a code fence inside it
cannot hide it; a `foldrun-ignore` in your own file still accepts one.

### config/unknown-field

*warn or info.* A frontmatter key that this kind of file does not read. There
are three cases, each with its own message:
- **A near-miss** of a real field (`tolls:`, `triger:`, `disallowed_tools:`) is
  a warning that names the field it meant. YAML accepts a typo, so it is
  silently ignored, and `tolls: [web]` leaves the agent with no tools.
- **A field read somewhere else** is a warning that says where it goes.
  `timeout: 3600` on an agent is a rule on the flow line, so it belongs under
  the agent's line in the flow. `language:` on a flow is read from the agent or `AGENTS.md`.
- **A field like nothing foldrun reads** (`favourite_colour:`) is a note,
  since another tool may own it.

### config/wrong-type

*warn.* The right field holding the wrong kind of value: a map where a list
of names goes (`tools: {web: true}`), a list where one word goes. The runtime
does not read it. The message says what the field takes.

### config/unknown-model

A `model:` value such as `banana` that the checker cannot recognize. Use a
family such as `fable` or `ergo`, a pin such as `opus-5.5`, an explicit model
ID such as `claude-opus-5-5`, or a name such as `openai/gpt-6-luna`. The
warning appears in local check, the deployed project check, and the editor.
It does not block a save or deploy.

### config/invalid-value

*warn.* A value that does nothing, or quietly does something else:
- `effort: extreme` runs at the model's default;
- `permissionMode:` other than `plan` is ignored;
- `trigger: sometimes` never fires;
- a `schedule:` the scheduler cannot read (`every day`) never fires. This is
  checked with the scheduler's own cron parser;
- an unknown HTTP method in `methods:` is dropped;
- a duration that is not one (`debounce: soon`).

Aliases count as valid: `effort: quick` is `low`. Fields another rule already
checks in depth (`network:`, `limits:`, `timezone:`, `web:`) are left to it,
so nothing is reported twice.

### config/missing-field

*error.* A skill's `SKILL.md` or a `tool.md` is missing a readable, non-blank
`description`. Describe what it does and when to use it. This error blocks
new deploys and stays visible even with a `foldrun-ignore` comment. Existing
revisions can still be restored.

A legacy flat skill with frontmatter and no readable description gets a
warning because the runtime skips it.

Every field these four rules know is listed, with its type and values, in one
place in `@foldrun/core` (`frontmatter-fields.ts`), and so is every rule a
flow line takes (`retry:`, `verify:`, `each:` …). The editor's completions
come from the same list (agents, AGENTS.md, flows and the rules on their lines,
tools, skills, evals and hooks, library copies included), so what the editor
suggests and what `check` and the flow parser accept cannot drift apart.

The editor completes real files and folders one level at a time, including
uploaded files under `storage/`. Type a path in `inputs:`, `preview:`,
`schema:`, `verify: file:`, or after `rows of` in `each:` and `when:`.
In a command on a `run:` line or in agent instructions, start with `project/`
or the older `workspace/` prefix. Hook editors and forms offer current
events and callable tool names. `foldrun project vocabulary --json` lists
the project's names and paths.

### paths/missing

*warn.* A literal project or storage path could not be found. The warning
can suggest a nearby existing path. For a file created during a run, check
that its producer runs before the step that needs it.

Local and deployed checks run this rule only with a complete path inventory.
They skip it if the inventory reaches its limit or a directory or storage index
cannot be read. In that case, a clean check gives no confirmation that the
referenced paths exist.

### hook/renamed-event

*warn.* A hook's `on:` uses an older event name, such as `tool.call`.
Use the replacement shown in the warning, such as `tool.before`.
Existing hooks still run on the renamed event.

### config/removed-field

An agent's old `size:` or `resources:` is an error. Replace the old
fields with the `compute:` line reported by the check.

*warn.* Delete the `max_output_tokens:` line wherever it appears in agent
or flow frontmatter or on a flow line. foldrun ignores this field.
Each reply can use the model's full allowance. If the maximum is unknown,
the runtime's default applies.

Since 16 Dec 2026, `model:` and `effort:` under a numbered flow line are
also ignored. The run records one notice on that line. To keep the first
attempt's settings, move them to the agent. A default in the flow's
frontmatter applies only when the agent leaves that setting unset. The
agent's own `model:` and `effort:` take precedence independently. A setting
moved to a shared agent applies in every flow that uses it. Use a dedicated
agent if the change should affect only this step.

For `model: [haiku, opus]` with `retry: 3`, set Haiku on the agent (or as the
flow default if that agent has no model), and write
`retry: {times: 3, model: opus}` on the line. Copy the existing retry count
into `times` (1–5). If the step never retried, leave retries off. An invalid
type or value in the `retry` option is reported as `config/wrong-type` or
`config/invalid-value`.

### config/agent-setting-wins

*warn.* Since 16 Dec 2026, an agent's own model and effort take precedence
over the flow's defaults. One warning per flow and agent lists the settings
both declare. If the agent should inherit one, remove it from the agent file.
See [model resolution](flows#model-resolution).

### config/cron-never-fires

*warn.* A `schedule:` the scheduler can read but whose day never comes:
`0 0 30 2 *` — every field is in range, and no February has a 30th. The flow
never runs and the schedule page lists no next run for it. Checked with the
scheduler's own rule (`cronCanFire` in `@foldrun/core`), so `check` and the
scheduler always agree. A day every named month has, or a weekday beside the
day (either then matches), fixes it.

### config/effort-fitted

*warn, online only.* An `effort:` (an agent's, a flow's default, or a
retry's) that the model this organization's agents run on does not have. Each model
takes its own levels: Claude and OpenAI's GPT-6 take all five, Gemini stops
at `high`, Kimi has `low`, `high` and `max`, DeepSeek runs `medium` and
`xhigh` as `high`. The agent is not refused: it runs at the nearest level the
model has, and its log says so, so a file stays valid when the organization
changes provider. Write a level the model has, or choose a provider whose
model has the one you want (Settings → Models). Checked on the
platform (the Checks page, a save, a deploy) when the organization runs on
foldrun's models; `foldrun check` offline does not know the organization's
choice, and an agent or project with its own `provider:` is not checked.

### config/ask-paid-wait

*warn.* An agent granted `ask` whose `ask: {timeout}` is longer than the
default 30 minutes, run with no question asked before it starts. While
`ask_person` waits for an answer, the agent's sandbox stays up and is charged,
up to its `timeout:` in the flow (or 30 minutes) in all. A question you know before
the work starts goes on the flow line as `ask: <question>`: the run parks with
no sandbox until someone answers, costs nothing while it waits, and the answer
reaches the agent's prompt ([flows](flows#every-rule-on-a-flow-line)). Keep `ask` in
`tools:` for the rare question that only comes up halfway through, with a
short `ask: {timeout}`. Each use is said where it runs: an agent on a flow line without
`ask:`, its `on-fail:` rescuer (gated as that agent is), a
`delegate:` pick on the line that picks (the chooser's `ask:` and `timeout:`
do not cover it), and an agent no flow runs on its own
`ask:` line. A `run:` command and a `[[flow:…]]` line make no model calls
and are not checked; the `on-fail:` rescuer of a `run:` line is.

### config/own-model-key

*error, online only.* An agent's or a project's `provider:` block — a model
endpoint and key of its own — on a platform whose admin turned own model keys
off (setting `models.byok`, off by default; [providers](providers.md#your-organizations-own-model-key)).
Every model call there goes through the platform's models, so a deploy, a
save and the organization AGENTS.md editor refuse the file, and an agent that still
names one is refused before it starts. Remove the block: the agent runs on
the organization's choice in Settings → Models. `foldrun check` offline does not
know the platform's switch and says nothing.

### config/conflict

*error.* A field written twice: at the top of the frontmatter and inside its
job block (`limits:` and `guardrail: {limits: …}`). Only the top one would be
read, so the file is refused until one is removed. See
[The four jobs](four-jobs).

### config/idempotency-with-debounce

*error.* A flow with both `idempotency:` (or a GitHub-signed webhook, which
dedupes on `x-github-delivery` by default) and `debounce:`. A delivery
folded into a burst has no run of its own to be found by, so the platform
cannot promise "one run per delivery" and "one run per burst" at once. Drop
`debounce:`, or set `idempotency: none` to debounce. The deploy refuses
the flow, and the trigger gate refuses its deliveries. See
[Flows](flows).

### skill/portability

*info.* A skill written for Claude Code sets a field foldrun does not act on
in a skill, or acts on only in foldrun code: `model`, `effort`, `context`, `agent`,
`background`, `hooks`, `paths`, `shell`, `allowed-tools`, `arguments` or
`disallowed-tools`. The skill still loads, and the note says what to do
instead. `model`, `effort`, `hooks` and a forked run (`context`, `agent`,
`background`) move to the agent (`model:`, `effort:`, `hooks:`,
`subagents:`). `allowed-tools` never pre-approves a tool: a skill may come
from anywhere, so an agent's tools stay its `tools:`, and foldrun code's questions
stay `/permissions`. `arguments` and `disallowed-tools` are used when a
person starts the skill in foldrun code with `/<skill> …`; an agent reads a skill
itself, with no arguments and no turn of its own to narrow, so for an agent
they move to `tools:` and `disallowedTools:`. `shell` and `paths` have no
equivalent: execution of a skill's `!` command blocks is deferred, and foldrun loads
skills on run tags (`when:`), not on files. See
[Skills](tools#skills--procedure-not-capability).

### Skill safety rules

*warning* in `foldrun check`; **blocking** when the skill is
[imported](tools#importing-a-skill). Code or text in a skill that does
something a procedure should not:

| Rule | What it finds |
|---|---|
| `skill/decode-run` | decodes base64 or hex and runs the result |
| `skill/unsafe-load` | `pickle`, `dill` or `marshal` loads, or Python's `yaml.load` without a safe loader |
| `skill/download-run` | downloads a program and runs it |
| `skill/reverse-shell` | wires a network socket to a shell |
| `skill/credential-read` | reads private SSH keys, AWS, Claude or Codex logins, `.netrc`, gh, docker, gcloud or kube credentials |
| `skill/keychain` | reads or deletes keychain entries |
| `skill/persistence` | launchd, cron, systemd, login items, scheduled tasks, the Windows Run key, or edits to shell startup files |
| `skill/destructive` | `rm -r` of a home or system folder, `mkfs`, `dd` to a disk, a fork bomb |
| `skill/agent-override` | tells the agent to drop its rules, hide what it does, or act without asking |

*info*, and an OK asked for on import:

| Rule | What it finds |
|---|---|
| `skill/shell-injection` | Claude Code's `` !`command` `` lines and ```` ```! ```` blocks — foldrun never runs them before the skill is read |
| `skill/network` | the hosts it contacts (import only) |
| `skill/env-read` | environment variables it reads (import only) |
| `skill/install` | packages it installs (import only) |
| `skill/write-outside` | writes outside its own folder (import only) |

The importer also blocks a skill holding a written key (`secret/hardcoded`),
hidden Unicode (`content/hidden-unicode`) or `curl | sh`
(`supply-chain/pipe-to-shell`, except a sentence warning against it), and
asks about override phrases (`content/injection-phrase`), a file it leaves
out, a Claude plugin folder it cannot bring, and a skill with no
description. In `foldrun check`, `<!-- foldrun-ignore <rule>: <reason> -->` on the line
before accepts a finding in your own skill; an import never reads it, so a
blocking finding there is fixed in the skill, not ignored.

### config/misplaced

*error.* A setting inside the wrong job's block — `network:` under
`governance:` — is not read, so a protection you wrote would not apply; the
file is refused until it moves. The message names the block it belongs in, or
says to write it at the top when it does none of the four jobs. A key foldrun
does not read at all, inside a block, is only a note.

### config/graphql-operations

*warn.* A GraphQL tool (`url:` with `operations:` or `mutations:`) where something under `operations:`
will not become a tool: a document that does not parse, a `.graphql` file
that is missing or not beside the tool file, an operation with no name, a
subscription (not offered yet: it needs a stream), or a fragment the
operation uses that is in another document. Each is left out and the rest
are offered. When the list resolves nothing, the tool has no tools at all:
it fails closed and never falls back to the generic query tool. A tool with
no `url:` has nowhere to send. The
check parses with the same code a run uses. See
[GraphQL](tools#graphql--a-graphql-api-as-a-tool).

### config/websocket

*warn.* A WebSocket tool (a `ws://` or `wss://` `url:`) that will not open, or would send a
secret in clear: no `url:`, a `url:` that is not `ws://` or `wss://`, a
`${SECRET}` in `headers:` or `query:` of a `ws://` tool (a secret goes only
over `wss://`), a `${SECRET}` written into `url:` itself (nothing fills it
there — put it in `headers:` or `query:`), a `protocols:` entry that is not
a subprotocol name, or `base:`/`methods:`/`openapi:`/`operations:`, which a
WebSocket tool does not read. The runtime refuses the same: a tool with no
usable `url:` or with an HTTP tool's field gives its agent no send and no
read, and the agent gets none of its secrets or its host (`methods: [GET]`
does not make it read-only); its name still stands, so an organization tool of
the same name does not answer in its place. One that would send a secret in
clear will not open. See
[WebSocket](tools#websocket--a-live-connection-as-a-tool).

### config/socket-not-priced

*warn.* A `trigger: websocket` flow on a platform that has not set a price
for a held connection (`pricing.trigger_socket_hour` in the operator
console). The trigger is not for sale there: the flow deploys, but the
platform opens no connection and its trigger card says *refused — not
priced*. Nothing to fix in the file; ask the platform's operator, or use a
`webhook` trigger the sender posts to. See [Held
connections](flows#held-connections).

### config/grpc-proto

*warn.* A gRPC tool (`target:` and `proto:`) where something will not become a tool: a
`target:` that is not `host:port`, a `.proto` file that is missing, not
beside the tool file or does not parse, an import that cannot be found, a
client-streaming or bidirectional method (not offered), a `services:` or
`methods:` entry that names nothing, or a `max_messages:` that is not a
whole number above 0. Each
is left out and the rest are offered. When the list resolves nothing, the
tool has no tools at all: it fails closed and never offers every method. A
tool with neither `proto:` nor `reflection: true` has no methods. The check reads the files with the same
code a run uses. See [gRPC](tools#grpc--a-grpc-service-as-a-tool).

### tool/transport-field

*warn.* A tool that still says `transport:` (or the older `type: http`,
`script` or `mcp`). What a tool is follows from its fields: `run:` is your
code, `base:` an HTTP API, `url:` with `operations:` or `mutations:` a
GraphQL API, a `ws://` or `wss://` `url:` a WebSocket, `target:` a gRPC
service, `command:` or `url:` alone an MCP server. Where the line agrees
with the fields, delete it; where it disagrees, the fields win; where the
fields cannot tell (a GraphQL `url:` alone, a program in a fenced block),
the message says what to write so the line can go. See
[Tools](tools#tools).

### tool/flat-file

*warn.* A tool written as one file, `tools/<name>.md`. Every tool is a
folder, `tools/<name>/tool.md`, beside the files it needs (its program,
`.graphql` or `.proto` files, an OpenAPI document). The flat file still
loads; move it into its folder (`foldrun extract` does it for a program
written inside the file).

### tool/scripts-field

*error.* An agent with a `scripts:` field or a loose program in the project or library `scripts/` directory or `agents/<name>/scripts/` blocks deployment. Update tool `run:` paths and flow `run:` commands, shell `verify:` commands or `verify: file:` assertions that still target the retired directories. Update every other reference to the moved files, including flow `inputs:` paths and globs, and browser paths in `web.browse.init` and `web.browse.extensions` at any configuration scope. The runner also rejects already-deployed agents declaring `scripts:`, including an empty list. Install the CLI release that supports extracting agent `scripts:` entries, then run `foldrun extract`. Move ungranted helpers manually. Redeploy the migrated agents before upgrading the runner. Each program belongs beside `tools/<name>/tool.md`, with `run:` naming the file. Skill helpers stay under `skills/<name>/scripts/`. Deploy tool programs as UTF-8 source. For a binary dependency, give the skill attachment a binary extension such as `.bin` and update the program to read its bytes at the new path.

### config/invalid-frontmatter

*warn.* Frontmatter that YAML cannot read. The commonest cause is a value
holding a colon followed by a space, which ends the value early:
`description: the file format (Markdown, frontmatter, ::: directives)`.
Quote it: `description: "the file format (…, ::: directives)"`. The
message gives YAML's own error and its line.

Frontmatter opens with a bare `---` line (trailing spaces are fine). A word
after it, as in `---yaml` or `---json`, is refused the same way: the file is
read as frontmatter that does not parse, so open it with `---` alone.

A **skill** like that still runs: foldrun reads a skill by quoting such a
value and trying again. But the dashboard editor and the source API refuse
to save it, and other tools that read skills may not load it. When even the
second read fails, the skill has no name or description and is never loaded.
For the organization library's agents, tools and hooks, the runtime cannot read
the file at all. A project's own agent, flow, tool, eval, hook or
`AGENTS.md` with broken YAML is not this warning: a deploy refuses it, under
that file's own rule (`agent/config`, `flow/config` …).

### check/ignore-needs-reason

*warn.* A `foldrun-ignore` with no reason after a colon. It ignores nothing
until it has one.

### check's own rules

These are what `check` has always reported, now with ids so they can be
filtered, ignored and baselined. Each problem keeps its own level.

| Rule | Covers |
|---|---|
| `agent/config` | frontmatter that cannot be read; a tool, skill, colleague, sub-agent or hook that does not exist; retired tool names |
| `flow/config` | a flow line naming nothing, a rule the parser cannot read, `verify:` written as prose, a `verify: matches:` that is not a valid JavaScript regular expression, an arrangement that cannot have what its instruction asks for |
| `tool/config` | a `run:` program that is missing, an import nothing declares, a leftover `type:` |
| `skill/config` | a `SKILL.md` without a usable name or description, or one nobody may start (`disable-model-invocation: true`, or Codex's `allow_implicit_invocation: false`, with `user-invocable: false`); or an `agents/openai.yaml` whose policy cannot be read, which leaves only the `SKILL.md`'s settings in effect |
| `eval/config` | an eval that names nothing, has no cases, or has a `matches:` that is not a valid JavaScript regular expression |
| `hook/config` | a hook folder that is not a valid hook; a `hooks:` name that resolves to nothing |
| `knowledge/okf` | a knowledge or memory document that is not a conformant bundle entry, an unreadable date, a stale document |
| `workspace/config` | an `AGENTS.md` setting that cannot be read; a path a deploy refuses |
| `library/config` | the same, in the organization's shared library |
| `paths/project-spelling` | Use `project/storage/x`. Both `../../storage/x` and `project/storage/x` still resolve. |

## What it does not do

It reads files; it does not run them. Static rules catch what the files
say, not what a model will do with a page it has not read yet, so they are
the first line, not the only one: [network](network) policy, bound
[secrets](secrets), [hooks](hooks) and approvals hold at run time whatever
the files say. MCP servers are never started to inspect their tools, and no
URL is fetched.

### check/coverage

On the platform (the Checks page, the editor, `GET …/check` and the daily
rescan) the checks read a bounded amount. In `state/` and `memory/` (the
project's, or one agent's), which is what agents write as they run, a file
over 5 MiB is not read, and nor is anything past 32 MiB or 5,000 files in all.
The rescan lists what it left out, and keeps what it found in those files
before. Project, agent, flow, skill, tool, hook and eval definitions have a separate
64 MiB budget and a 5 MiB per-file limit. Other source files share a 64 MiB budget. The Checks page shows
how many files were read. The API lists each skipped path, its size and the reason.
`foldrun check` on your own machine reads everything.

Everywhere, `foldrun check` included, one rule is listed at most 100 times in
one file. The rest are counted in one more finding ("and N more like this").

### config/cap-raised

`config/cap-raised` names the closer file and its requested cap, then the
file that sets the tighter ceiling and its value. The runner uses the tighter
ceiling. Omit the closer value to inherit it.

<!-- field-places: generated by foldrun-core/scripts/field-places-doc.mjs -->
## Frontmatter in cloud and local runs

The local column covers `foldrun run` without a container. “Shared field reader” means both paths interpret the YAML value the same way. For each field’s meaning and its cloud and local behavior, run `foldrun check --schema agent`, substituting the file kind from the first column.

| File kind | Fields | Cloud | Local |
|---|---|---|---|
| agent | `name`, `description`, `owner`, `metadata`, `model`, `effort`, `media`, `tool_search`, `apis`, `mcpServers`, `remotes`, `web`, `provider`, `timezone`, `language`, `region`, `currency`, `units`, `calendar` | Shared field reader | Shared field reader |
| agent | `timeout`, `max_turns`, `limits` | Run executor applies the ceiling | Run executor applies the ceiling |
| agent | `compute` | Kubernetes resource limits | No sandbox resource limit |
| agent | `permissionMode`, `tools`, `disallowedTools`, `skills`, `agents`, `subagents` | Runner resolves the grant | Runner resolves the grant |
| agent | `second_model` | Platform service | No platform service in a manual run |
| agent | `hooks` | Runner and platform events | Runner events; platform events need their service |
| agent | `sandbox` | Own pod or parent sandbox | Shared files and network, separate context for own |
| agent | `secrets` | Declared grants; host-bound secrets through the proxy | Declared grants in the host process; no sandbox site binding |
| agent | `budget` | Runner checks the spending budget | Runner checks the spending budget |
| agent | `network` | Egress policy at the proxy, according to enforcement settings | No egress proxy around the process |
| agent | `runtime` | Packages in the sandbox image | Local package installation; system packages need a container |
| agent | `ask` | Person inbox | Local terminal |
| agent | `schedule`, `use`, `kind`, `type` | See compatibility behavior in the field description | See compatibility behavior in the field description |
| agent | `governance`, `guardrail` | See each member field | See each member field |
| agents-md | `name`, `description`, `owner`, `metadata`, `model`, `effort`, `foldrun_version`, `provider`, `web`, `timezone`, `language`, `region`, `currency`, `units`, `calendar`, `notify`, `capture`, `telemetry`, `judge` | Shared field reader | Shared field reader |
| agents-md | `timeout`, `max_turns`, `limits` | Run executor applies the ceiling | Run executor applies the ceiling |
| agents-md | `size`, `compute` | Kubernetes resource limits | No sandbox resource limit |
| agents-md | `mdagent_version`, `schedule` | See compatibility behavior in the field description | See compatibility behavior in the field description |
| agents-md | `runtime` | Packages in the sandbox image | Local package installation; system packages need a container |
| agents-md | `network`, `network_enforce` | Egress policy at the proxy, according to enforcement settings | No egress proxy around the process |
| agents-md | `hooks` | Runner and platform events | Runner events; platform events need their service |
| agents-md | `budget` | Runner checks the spending budget | Runner checks the spending budget |
| agents-md | `priority`, `concurrency`, `alerts`, `deploy_block` | Platform service | No platform service in a manual run |
| agents-md | `governance`, `guardrail`, `observability`, `evaluation` | See each member field | See each member field |
| flow | `name`, `description`, `owner`, `metadata`, `model`, `effort`, `approve_within`, `pause_when`, `approvers`, `live` | Shared field reader | Shared field reader |
| flow | `timeout`, `max_turns`, `limits` | Run executor applies the ceiling | Run executor applies the ceiling |
| flow | `size`, `compute` | Kubernetes resource limits | No sandbox resource limit |
| flow | `network` | Egress policy at the proxy, according to enforcement settings | No egress proxy around the process |
| flow | `trigger`, `schedule`, `timezone`, `overlap`, `issues`, `priority`, `catchup`, `on`, `signature`, `signing_secret`, `delivery`, `after`, `at`, `url`, `every`, `path`, `protocol`, `headers`, `query`, `protocols`, `send`, `filter`, `idempotency`, `debounce`, `throttle`, `sla`, `disable_after`, `a2a` | Platform service | No platform service in a manual run |
| flow | `hooks` | Runner and platform events | Runner events; platform events need their service |
| flow | `budget` | Runner checks the spending budget | Runner checks the spending budget |
| flow | `kind`, `type` | See compatibility behavior in the field description | See compatibility behavior in the field description |
| flow | `governance`, `guardrail`, `observability` | See each member field | See each member field |
| tool | `name`, `description`, `owner`, `metadata`, `type`, `outward`, `base`, `headers`, `query`, `methods`, `openapi`, `operations`, `mutations`, `persisted`, `rate`, `timeout`, `run`, `args`, `interpreter`, `test_mode`, `code`, `command`, `env`, `plugin`, `cwd`, `url`, `protocols`, `target`, `proto`, `reflection`, `services`, `plaintext`, `max_messages` | Shared field reader | Shared field reader |
| tool | `transport`, `guide`, `kind` | See compatibility behavior in the field description | See compatibility behavior in the field description |
| tool | `secrets` | Declared grants; host-bound secrets through the proxy | Declared grants in the host process; no sandbox site binding |
| tool | `runtime` | Packages in the sandbox image | Local package installation; system packages need a container |
| tool | `network` | Egress policy at the proxy, according to enforcement settings | No egress proxy around the process |
| skill | `name`, `description`, `owner`, `metadata`, `when`, `when_to_use`, `disable-model-invocation` | Shared field reader | Shared field reader |
| skill | `license`, `compatibility`, `allowed-tools`, `user-invocable`, `disallowed-tools`, `model`, `effort`, `context`, `agent`, `background`, `hooks`, `paths`, `shell`, `arguments`, `argument-hint`, `kind`, `type` | See compatibility behavior in the field description | See compatibility behavior in the field description |
| eval | `name`, `description`, `owner`, `metadata`, `agent`, `flow`, `model`, `effort`, `live`, `inputs` | Shared field reader | Shared field reader |
| eval | `trigger`, `sample`, `improve` | Platform service | No platform service in a manual run |
| eval | `kind`, `type` | See compatibility behavior in the field description | See compatibility behavior in the field description |
| hook | `name`, `description`, `owner`, `metadata`, `tool`, `timeout`, `can` | Shared field reader | Shared field reader |
| hook | `on` | Runner and platform events | Runner events; platform events need their service |
| hook | `secrets` | Declared grants; host-bound secrets through the proxy | Declared grants in the host process; no sandbox site binding |
<!-- /field-places -->
