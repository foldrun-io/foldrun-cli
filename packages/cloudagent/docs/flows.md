# Flows

A flow is a markdown file under `flows/` that calls agents in a pattern: one
after another, side by side, on a branch, fanned out over a list, or in a
loop. Each line of the flow is numbered, and the number is the agent's
**group**. Groups run in ascending order, and each agent receives the results
of **every** earlier group, oldest first — a group-3 reporter sees what group
1 measured, not only what group 2 diagnosed. Output passing is the default,
not configuration. The handoff is capped (about 30,000 characters); over it,
the oldest groups are dropped whole and the newest kept.

```markdown
---
name: weekly-digest
trigger: schedule
schedule: "0 8 * * MON"
timezone: Australia/Sydney
---

1. [[researcher]] — gather this week's competitor updates
2. [[writer]] — turn the research into a 300-word digest at outputs/digest.md
```

## The flow line

```
<group><marker>. [[<agent>]] — <instruction>
```

- **Group** — agents sharing a number run **side by side**; the next group
  starts when all of them finish and receives every result, labelled per
  agent. Agents of one group can talk while they run when they hold
  `tools: [peers]` (a writer asks the image-maker beside it for the file name
  instead of guessing — [agents](agents.md#asking-a-colleague-beside-you)). A
  gate (`!`, `ask:`, `wait: event`) holds its whole group, so a gated agent
  numbered the same as another starts beside it on approval, not after it —
  `check` warns about that, and about a gap in the numbers (3, 3, 4, 5, 5!, 7
  is a renumbering that missed one line).
- **Marker** — `?` makes the agent optional (it fails without failing the
  flow); `!` parks it for a human, the shorthand for `approve: true`.
- **Target** — the first link on the line is structural: the agent that runs,
  or `[[flow:name]]` for a whole flow composed in place. Cycles, and nesting
  past three levels, are errors. Rules under a `[[flow:name]]` line are not
  applied to the nested flow's agents — only `?` and the instruction carry —
  and `check` names any it finds.
- **Instruction** — everything after the dash. Other `[[links]]` in it resolve
  to real paths before the model sees them.

The agent's rules in this flow are indented lines under its flow line.
When the same agent appears twice in a flow, its place is named by number and
agent together: `3 · writer`.

## The rules in five groups

Every rule on a flow line does one of five jobs. The full list, with every
detail, is in [Every rule on a flow line](#every-rule-on-a-flow-line) below.

| group | rules | what they decide |
|---|---|---|
| **Quality** | `verify:` | did the agent do what it owed this time? A shell command or an assertion (`contains:`, `not-contains:`, `matches:`, `file:`, `judge:`); see [Quality](quality) for how it differs from check and evals |
| **Failure handling** | `retry:`, `on-fail:` (the rescuer), `?` (optional) | what happens when the agent fails: try again, hand it to another agent, or carry on without it |
| **Pattern** | `when:` / `case:` / `else:`, `loop:` / `until:`, `each:` / `max:` / `parallel:`, `delegate:`, `[[flow:name]]` | which agents run, how often, over what, and who is handed the work next |
| **People** | `!` (`approve:`), `ask:`, `wait:` (and `preview:`, what the gate shows) | where the run parks for a person, a question or an outside event |
| **Limits** | `timeout:`, `max_turns:`, `limits:` per agent; `budget:` once for the whole run, in the flow's frontmatter | how long, how many model turns, how many calls, and how much money |

**The order on failure.** When an agent fails — its `verify:` does not hold,
it errors, or it runs out of time or turns:

1. `verify:` fails, and the failure counts as the agent failing.
2. `retry:` tries the agent again, up to its count, waiting between tries.
3. Still failing, `on-fail:` hands the work to the rescuer, with the failure
   as context. The rescuer owes the same `verify:` (and `output:`, and a
   loop's `until:`) the agent owed.
4. Still failing, an optional agent (`?`) is passed and the flow continues;
   otherwise the run fails.

The rules that change what the agent is handed (`output:` / `schema:`, `run:`, `context:`, `inputs:`,
`reuse:`) sit beside these and are listed in the same table.

### Waiting until a time

To do something at a time somebody chose ("post this tomorrow at 7 pm"), let
one agent say when, and the next one wait for it:

```markdown
1. [[planner]] — Read the order and say when it goes out.
   run: node project/tools/orders/when.mjs
   output: json
2. [[poster]] — Post it.
   wait: until publish_at
```

- **What follows `until`** is a field of the JSON the agent before returned
  (`publish_at`, or `post.publish_at` for a field inside another), or a date
  and time written in the flow: `wait: until 2027-01-03T19:00`.
- **A time is** `2027-01-03T19:00`, on the clock the agent works to
  ([`timezone:`](#timezone--the-clock-the-agents-work-to)), or one with its
  own offset: `2027-01-03T19:00+03:30`, `2027-01-03T15:30Z`.
- **Waiting is free.** The run sleeps with no sandbox, as with `wait: 3d`. No
  flow on a schedule has to look for what is due.
- **It never starts early.** A missing field, a value that is not a date and
  time, or a time more than 30 days away fails the agent and says why. A time
  that has passed starts at once.
- **Leave `overlap:` unset** in such a flow. A sleeping run is a live one, so
  `queue` would hold the next order until this one has woken, and `skip` would
  drop it.
- **The time is read once**, when the run reaches the agent. If somebody may
  cancel or move it meanwhile, have the agent check again before it acts, or
  stop the run and start another.

## What a gate shows

An agent parked at a gate shows, in its approval box, the previous group's
replies, rendered, and every file under `storage/` those replies name —
images as pictures, markdown and text as text. `preview:` makes that
explicit:

```
5! [[publisher]] — commit and push
   preview: draft/*.mdx, draft/images/*.webp
```

The globs are resolved against `storage/` at the moment the run parks, so
the approver reads the whole article and sees its cover before saying GO,
whether or not the reviewer remembered to name them. The rule for the agent
before a gate is still to reply with a summary and name its files; the
declaration is what makes the preview not depend on that.

An instruction may wrap. Indent the continuation, the way a rule is
indented, and the whole thing is one instruction:

```
1. [[writer]] — write the article and make sure it covers
   the three points we agreed, then hand it to the editor
   with a note about tone
   timeout: 900
```

**An instruction ends where its flow line ends.** A line joins the
instruction only if it follows the flow line, or a line that already joined
it, with nothing in between: the first blank line, rule, unindented line,
heading, bullet, quote or bold paragraph finishes the instruction, and
everything after it is prose. Without that rule a flow's commentary below the
last line became part of the last agent's orders — the indented *wrapped
lines* of a bullet list read as instructions while the `- ` lines around them
did not.

Unindented prose between flow lines stays prose and is ignored, so a flow
file's commentary is undisturbed.

`cloudagent check` notes every instruction that wraps. It is read in full, but
the parser had to decide where it stopped, and the line under a wrapped
instruction is one edit away from being a paragraph. Prefer one line, however
long, so what the agent is told does not depend on where the next paragraph
begins.

## Every rule on a flow line

These are all of them: the flow parser reads exactly this list (one list in
`@foldrun/core`, `frontmatter-fields.ts`), and the dashboard's editor
suggests each one as you type on the indented line under an agent. An
indented `word: …` that is not one of them is part of the agent's
instruction.

| rule | |
|---|---|
| `when:` | run only if the **previous group's** result has a line **beginning** with this marker — non-exclusive, every match runs. `when: rows of <path>` runs only if that CSV has a data row |
| `case:` | exclusive branch: the **first** `case:` whose marker begins a line of the previous group's result runs, the rest are routed past |
| `else:` | runs only when no `case:` in the group matched |
| `each:` | fan out — `lines`, `items`, or `rows of <path>` |
| `max:` | cap the fan-out (default 10, hard cap 20; dropped items are logged) |
| `parallel:` | how many instances of an `each:` agent run at once (1 to 20); unset is all of them |
| `loop:` | send the flow back one group up to N times (capped at 5) |
| `until:` | the marker that ends the loop |
| `output:` | `json` — the reply must end with one ```json block, parsed and passed on losslessly |
| `schema:` | with `output: json` — the JSON Schema the value must satisfy: one-line JSON, a YAML block under the key, or a file under the project |
| `retry:` | extra attempts, from 0 to 5. A mapping like `retry: {times: 1, model: opus, effort: high}` changes settings only on retries. A retry mapping on a `[[flow:…]]` call has no effect, and `flow set` rejects it on that line. Configure retries on the relevant agent lines inside the called flow. [How retries choose a model](#model-resolution). Each retry waits — 15 s, 30 s, 1 m, 2 m, 4 m, jittered — holding no sandbox while it waits; a stop ends the wait. An attempt the cluster ended for want of memory or disk (OOMKilled, Evicted) can retry with more memory or disk where `compute:` leaves room. An agent refused because the model usage cap is reached is not retried: the window resets in hours, not within the waits. An `outward` agent whose check failed after its tools ran is not retried — the retry would send again; `check` and `deploy` warn on `retry:` on an outward agent, because a failure mid-send is still retried |
| `timeout:` | seconds, or `90s` / `15m` / `4h` / `3d` — **the only clock there is** |
| `max_turns:` | the most model turns before the agent is stopped (1 to 500) — the third bound beside `budget:` and `timeout:` |
| `limits:` | the agent's call limits in this flow, on one line — `limits: {web.search: 10, calls: 50}` — combined by taking the lowest count per key. A call past one is refused, never run ([Tools](tools#limits--how-many-calls-an-agent-may-make)) |
| `verify:` | a shell command, or an assertion (`contains:`, `matches:`, `file:`, `judge:`). The shell runs in the agent's folder and gets the agent's final turn in the file `$FOLDRUN_REPLY_FILE`; `project/…` reaches the project root there, and in `file: project/storage/x.md`; `node project/tools/x/check.mjs` runs as its own main module, so a check it makes counts ([Agents](agents#where-files-live-from-the-agents-point-of-view)). The check runs on what is left of the agent's `timeout:` (at least 30 s of it); with no `timeout:` it has no clock either. A stop ends it |
| `approve:` | park until a person releases it |
| `ask:` | the same gate carrying a question; the typed answer reaches the prompt (a plain approval with no note reaches it as "approved with no note"). The run parks with no sandbox while it waits, so it costs nothing: prefer it to an agent's `ask_person` while it works, whose wait is paid, for any question known before the agent starts |
| `preview:` | what the gate shows: paths under `storage/` (a `project/storage/` prefix is accepted), comma-separated, globs allowed — `draft/*.mdx, draft/images/*.webp`; at most 12 files |
| `wait:` | `3d` (`s`/`m`/`h`/`d`, capped at 30 days), `until publish_at` ([a time](#waiting-until-a-time)) or `event` — the run page shows the event URL and can release it with a payload, recorded as released by you (approve with `payload`) |
| `on-fail:` | another agent takes the work over, with the failure as context — and, for a gated agent, the person's approval and answer, which it acts within. The rescuer owes what the agent owed: its `verify:`, its `output:`, and a `loop:` line's `until:` marker (a loop that runs out of cycles goes to its rescuer too). A `verify:` that accepts `BLOCKED` never fails, so it never reaches the rescuer. An agent refused by the model supply itself — a spent usage window, a credential refused — is not handed to a rescuer on the same supply (the same `provider:`, or both on the project's): it would be refused the same way, and the issue is filed as the cap or the credential |
| `delegate:` | who the agent may hand follow-up work to, at most 5: the agent does its own work, ends its reply naming its picks (or none), and they run next |
| `run:` | the line runs this shell command in its agent's sandbox and calls **no model** — see [Commands in place of a model](#commands-in-place-of-a-model) |
| `context: inputs` | the agent is handed its instruction and the files its `inputs:` names, not the earlier agents' results or data (`all`, the default, hands them on) — see [Reusing an answer](#reusing-an-answer) |
| `inputs:` | the project files the agent works from, `project/…` paths or globs, comma-separated, or `none` — named in its prompt, and pinned by `reuse:`. Large stored files it does not name are not brought: see [Which files an agent is given](#which-files-an-agent-is-given) |
| `reuse: true` | a read-only checker given exactly the same as an earlier run (same instruction, files, agent and model) takes that run's answer instead of running: nothing is charged — see [Reusing an answer](#reusing-an-answer) |

### What is retried without a `retry:`

Some failures are the platform's or the network's, not the agent's, and are
tried again whoever wrote the flow:

| what went wrong | what happens |
|---|---|
| the agent's model connection was cut (the worker or the egress proxy restarted) | the agent runs again, up to twice |
| the model wrote a tool call out as text instead of making it, so nothing ran | the agent runs again once, told what went wrong |
| a connected organization's token (`oauth2` secret) could not be refreshed for a network blip, a 5xx or a 429 | tried three times, about 1 s and 3 s apart; a refusal (revoked, wrong client) is not retried and mails the reconnect link |
| a `web` provider timed out or answered busy | tried three times, about 2 s and 6 s apart (see the web tool) |

A [command](#commands-in-place-of-a-model) is never run again by itself: only
its own `retry:` runs it again. None of the platform's own re-runs of an agent
happens once a tool that can act outside the project has run in that attempt:
the post may already be up. When an agent still fails, the run says so —
`notify:` sends `failed` (and `blocked`, for a run that finished but refused),
and the run page's **Re-run from here**, `cloudagent rerun <run-id> --from <n>`
or `POST …/runs/<id>/rerun` start it again once the cause is fixed.

### Routing

```markdown
1. [[classifier]] — reply with exactly one word, BUG or QUESTION
2. [[debugger]] — investigate and fix
   case: BUG
2. [[writer]] — answer it clearly
   case: QUESTION
2. [[triager]] — neither label fit; say what is missing
   else: true
```

`when:` is the non-exclusive sibling — every matching agent runs — which is
why routing has its own vocabulary instead of a mode on `when:`.

**A marker leads a line.** `when: BLOCKED` and `case: BUG` look for a line
that begins with the marker, not for the word anywhere in the text. Markdown in front of it is
fine — a heading, a bullet, bold — and a longer word that merely starts the
same way is not a match.

**And it is the previous group's line.** The prompt hands an agent every
earlier group; a gate reads only the nearest earlier group that produced a
result. A classifier's `BUG` two groups back does not reopen `case: BUG`
after the debugger has answered it, and a group routed past entirely is
looked through rather than read as silence.

This matters more than it sounds. It used to be a plain search of the whole
text, which meant an agent writing

> There are no BLOCKED items this week.

opened the gate. Saying a marker is absent necessarily names it, so the more
carefully an agent explained itself the more likely it was to trip its own
condition. Write verdicts as headlines — the line leads with the marker,
which is the house convention anyway — and both readings agree.

**Or ask the data.** `when: rows of project/storage/queue.csv` runs the
agent only if that CSV has a data row — the same file, read the same way, as
`each: rows of`. Use it for the agents after a fan-out:

```markdown
1. [[scan]] — write every open item to storage/queue.csv
2. [[writer]] — one draft per item
   each: rows of project/storage/queue.csv
3. [[sheet]] — collate the drafts
   when: rows of project/storage/queue.csv
4! [[poster]] — publish what was approved
   when: rows of project/storage/queue.csv
```

On a day with nothing in the queue the writer skips itself, and without the
`when:` the sheet and the gate would still run — a skipped fan-out leaves no
result, so there is no marker to read, and a person is asked to approve
nothing. With it, the run ends after the scan. A missing file, a header on
its own, or a path outside the project all skip, and the skipped agent says
which.

For `case:` it matters more, because routing is exclusive. A label picked
out of a sentence does not merely run an extra agent: "this is not a
COMPLAINT, it is a QUESTION" used to reach the complaints handler and skip
the right branch entirely.

### The critic loop

```markdown
1. [[writer]] — draft the post
2. [[editor]] — review it; end your reply with APPROVED when it is ready
   loop: 3
   until: APPROVED
```

The marker must stand **alone on its own line** (case-insensitive; emphasis and
trailing punctuation are ignored). "APPROVED once the citation is fixed"
contains the word but is a rejection, and reading it as a pass would end the
loop with the correction unmade. Notes may follow on later lines, so an
approval with a list of nits still passes. When no such line appears, the
previous group and this one run again, at most `loop:` extra cycles; a loop
that exhausts its budget fails the editor.

### Fan-out

```markdown
1. [[scout]] — list the competitor URLs, one per line
2. [[analyst]] — analyse this one site
   each: lines
   max: 10
```

`parallel: 2` under an `each:` agent runs two instances at a time instead of
all of them — for twenty browsing agents against one site, or one vendor's
rate limit. An instance waiting for a slot rents nothing, and the fan-out
event says `6 instances, 2 at a time (parallel:)`. Unset is what fan-out
always did: everything at once.

`each: lines` splits what the previous agent **concluded** — its final reply,
not every turn it wrote along the way — into non-empty lines (list markers
stripped). An agent that narrates while it works ("Now let me write the
file…") does not fan those sentences out. For a list that must survive
exactly, have the earlier agent write a file and use `each: rows of`.
`each: items` reads the array an earlier agent returned with `output: json`.
`each: rows of project/storage/leads.csv` runs one instance per data
row, each receiving the header plus its row. Instances run in parallel and are
labelled by their item in the next group's context.

### Structured handoff

```markdown
1. [[extractor]] — return the rows you found
   output: json
2. [[checker]] — check this one row
   each: items
   verify: jq -e '.total > 0'
```

`output: json` is the one structured handoff in the grammar: the value reaches
the next group beside the prose as `<previous_step_data>` — a URL `1 · extractor`
found arrives at the agent in group 3 as the URL, not as a re-reading of the
extractor's paragraph — and rides the run record as `data`. A shell `verify:`
receives it on stdin.

`schema:` says what shape that value must have:

```markdown
1. [[extractor]] — return the rows you found
   output: json
   schema:
     type: array
     items:
       type: object
       required: [name, url]
       properties:
         url: { type: string, pattern: "^https://" }
```

One-line JSON works too (`schema: {"type": "array"}`), and so does a file
under the project (`schema: workspace/schemas/lead.json`, JSON or YAML). The
schema is quoted whole in the agent's prompt, so the model is told what it
must produce rather than left to guess from field names, and the value is
checked where it is parsed. One that does not fit fails the agent with the
field named — `schema: the value does not fit — /0/url: does not match
^https://` — the same failure as no value at all. The check is the
hand-written subset of JSON Schema: types, `required`, `properties`,
`enum`, ranges, `pattern`, `items`, `additionalProperties`, `anyOf` /
`oneOf` / `allOf` / `not`, and a local `$ref`; formats are accepted and not
checked, so a date that must be a date belongs in a `verify:`.

### Commands in place of a model

Some work needs no model: run the tests, build the site, convert a file, call
a script that already knows what to do. `run:` on a flow line runs that
command in place of the agent's model, and the line passes when it exits 0:

```markdown
1. [[builder]] — Build and test.
   run: npm ci && npm test
   timeout: 15m
2. [[writer]] — Write the release notes from what changed.
```

- **It runs as the agent, without its model.** The command runs with
  `bash -lc` in the agent's folder (`agents/<name>/`, so `project/…`
  reaches the project), in the agent's sandbox, with its `runtime:`, the
  secrets it lists under `secrets:` (not ones only its tools name), its hooks,
  and its `network:` list — the trusted sites plus what it declares; a web
  tool does not open it, since the command uses none of the agent's tools.
  The agent must be allowed Bash
  (`tools: [code]`, not taken away by `disallowedTools:` or `permissionMode:
  plan`), and every `tool.before` hook sees the command as a `Bash` call: it may
  refuse it or rewrite it, and a rewrite is checked again.
- **No model is called and nothing is charged for tokens.** The sandbox's
  compute is charged as for any agent.
- **Exit 0 passes; any other exit fails the line**, with the exit code (or
  the signal that ended it) and the last 4 KiB of stderr in the run's trail.
  stdout (its first 64 KiB) is the result, which the next group reads.
  The agent's secrets are masked in both, however short, a value the cap cut
  through included.
  The command gets the agent's environment and nothing a model uses: no MCP
  servers, APIs, colleagues or second model.
- **Inputs arrive as files, never pasted into the command.** What the earlier
  agents returned (the same text a model reads as its previous results)
  is in the file `$FOLDRUN_PREVIOUS_FILE`, an `each:`
  instance's item in `$FOLDRUN_ITEM_FILE` (for `each: items` also as JSON in
  `$FOLDRUN_ITEM_JSON_FILE`, so the string `"42"` and the number `42` stay
  apart), what a `wait: event` received in `$FOLDRUN_EVENT_FILE`, the line's
  own instruction in `$FOLDRUN_TASK_FILE` (on the flow's first line it has the
  run's task after it; the file is there only when that text is not empty),
  and the previous agent's `output: json` value comes in on stdin. Nothing a
  model or a sender wrote is ever spliced into the command's text.
- **`output: json`** reads the whole of stdout as one JSON value (`false` and
  `42` count), checked against `schema:` when the line has one.
- **`verify:`, `timeout:`, `when:`, `case:`, `each:`, `approve:`,
  `wait:` and `on-fail:` work as on other agent lines.** `timeout:` and a stop
  end the command's whole process group.
- **Command retries take a count only**, for example `retry: 2`. A retry
  mapping on a command line accepts only `times`. Setting `model` or `effort`
  in that mapping is a validation error.
- **Never run again by itself.** A command may have deployed or pushed, so
  none of the platform's own retries applies to it; only its `retry:` runs it
  again, and only after a recorded failed exit (a non-zero code or the signal
  its `timeout:` sent). A command that exited 0 and then failed its `verify:`
  or `output: json` check is not retried (what it did is done), nor one whose
  end never came back, and a command interrupted by a platform restart
  fails rather than start over. Its `on-fail:` rescuer takes over the same
  way: only when the attempt's command is recorded as failed, or as never
  started. A rescuer that does take over reads the command's exit code
  and stderr first, then its stdout.
- **Only in a sandbox.** An agent on your own machine (`cloudagent run` with no
  isolation) has no sandbox, so a command there is refused; set
  `FOLDRUN_RUN_ISOLATION=container` to run it in Docker. A flow made only of
  commands needs no model key to run there.
- **What cannot go with it**: `max_turns:`, `delegate:`,
  `ask:`, `limits:` and `verify: judge:` (each is about a model or its tool
  calls), and a `[[flow:…]]` line. `cloudagent check` names each one. A
  `[[flow:…]]` line is refused when the flow is loaded, before any agent runs.
  The other options cause the line to fail when it starts, without a retry.
  A line with `ask:` never waits for an answer first or passes to its
  `on-fail:` agent without the required approval. A flow of commands that
  names an `on-fail:` agent still needs a model key because the rescuer
  calls its model.

On the canvas it is **Run a command**; from a terminal, `cloudagent flow add
<flow> command --at <n> --run "<command>"` (`--off` takes it off).

### Which files an agent is given

An agent's sandbox starts with a copy of the project, `project/storage/`
included. In a project that keeps videos or large exports, that copy is most
of the time a small job takes. `inputs:` says what the agent works from, and
large files of `project/storage/` (1 MiB and more) it does not name stay behind:

```markdown
1. [[bot]] — Look for an order that waits.
   inputs: none
   run: node project/tools/orders/next.mjs
2. [[editor]] — Edit the video.
   inputs: project/storage/inputs/**
```

- Files under 1 MiB, and everything outside `project/storage/`, are always
  there. The run's trail says how many files were not brought, and their size.
- Without `inputs:` the agent is given everything.
- A `run:` or `verify:` command sees the same files as the agent, so name what
  it opens. An agent can still write to a path that was not brought: if the
  project has a file there, its version is kept beside it as a conflict copy.
- On your own computer without a sandbox, an agent works in the project folder
  itself, so every file is there.
- What comes back is only what the agent changed, with or without `inputs:`.

### Reusing an answer

A flow that checks a site page by page asks the same question about the same
page on every run, and pays for it each time. `reuse: true` lets an agent
take the answer an earlier run gave when it was given exactly the same thing:

```markdown
1. [[checker]] — Check the pricing page against the plan.
   inputs: project/storage/site/pricing/**, project/knowledge/plan.md
   context: inputs
   reuse: true
   verify: matches: ^PASS
2. [[checker]] — Check the about page.
   inputs: project/storage/site/about/**
   context: inputs
   reuse: true
```

If only the about page changed since the last run, `1 · checker` is answered
from the kept answer, at no cost, and `2 · checker` runs. The run page shows a
reused answer as **Reused**, with the run it came from.

- **`inputs:` says what the agent reads.** Those files, the agent's own folder
  (`agents/<name>/`, without `outputs/` and `inputs/`) and the project's
  `AGENTS.md` are pinned: their bytes and times go into the key, and those
  files, exactly as hashed, are **all the agent's sandbox is given**. Nothing
  else of the project or the library is there. A file the agent should read
  belongs in `inputs:`.
- **`context: inputs`** keeps the earlier agents' results and data out of
  this one (its prompt, a command's `$FOLDRUN_PREVIOUS_FILE` and stdin), and
  the earlier turns of a conversation too, so the answer depends on the files
  and not on how another agent happened to word its summary. A rescuer
  (`on-fail:`) and an agent it delegates to are held the same way. What the
  agent itself asks for still reaches it: the body a `wait: event` received, a
  person's answer to its `ask:` or gate, and a message sent to it while it
  runs. It works on any flow line, not only a reused one; `cloudagent check`
  warns when it has no `inputs:` beside it, and refuses it with `each: items`
  or `each: lines` (each instance would be handed a piece of the earlier
  results: use `each: rows of` a file in `inputs:`) and on a `[[flow:…]]` line
  (set it on that flow's own lines).
- **The key** is everything the answer depends on: the project, the agent,
  its whole system prompt (the date is in it), the instruction, the model,
  provider, effort, the model's reply limit, `max_turns:`, `limits:`, the
  pinned files, the sandbox image and size, and the line's `verify:` and
  `output:`. Change any of them and the agent runs.
- **Only a read-only checker may reuse.** Its agent has `tools: [read]` and
  `disallowedTools: [install]`, no `secrets:`, `hooks:`, `runtime:`,
  `mcpServers:`, `apis:`, `remotes:`, `agents:` or `subagents:`,
  and its flow line has no `approve`, `ask:`, `wait:`, `delegate:`, `loop:`,
  `until:`, `each:`, `run:` or `[[flow:…]]`, and only a `verify:` that reads
  the reply (`contains:`, `not-contains:`, `matches:`), checked again on the
  kept answer. `cloudagent check` names what stands in the way. An agent that
  cannot reuse runs as usual and says why on its trail.
- **Kept for 7 days**, from the run that produced it, and only when that
  attempt finished cleanly: no fallback provider, no message from a person
  while it worked, no refused write, not a test run. A reused answer is never
  kept again, so its age never renews.
- **Only in a sandbox, on an ordinary run**: not a test run, a conversation
  turn, an A2A or end-customer run, a run on a sent folder or one with
  uploaded files, a delegated job or a rescue.
- **A loop that winds back runs the agent again**: a loop asks again by design.
- **To run everything fresh**, start the run with `fresh` (`cloudagent run
  <flow> --fresh`, the run dialog's **Run fresh**, or `"fresh": true` on `POST
  /v1/projects/<ws>/flows/<flow>/run`). Its answers are kept for the next run.

### Verification is where arithmetic goes

The rules on a flow line are matched as **text**, deliberately. Anything that
must be decided by a number belongs in a command that can be tested:

```markdown
   verify: jq -e '.total > 0'
   verify: contains: $34
   verify: judge: quotes the real price
```

`contains:`, `not-contains:` and `matches:` (a JavaScript regular expression, case-insensitive; no inline `(?m)`, write `(^|\n)` for a line start) test the agent's **conclusion** —
its final reply, the same text the run's headline is read from — so an agent
that narrated between tool calls and then opened its answer with `BAD — …`
passes `matches: ^BAD\b`. `judge:` grades the same conclusion as "the reply", with everything the agent wrote before it shown alongside as context, so a claim about the work can still be checked.

The command sees what the agent's scripts saw — its secrets, `FOLDRUN_RUN_ID`,
`FOLDRUN_AGENT`, `FOLDRUN_WORKSPACE`, `FOLDRUN_DATE`, `TZ`, and `FOLDRUN_API_URL` (this install's own API, when it has a public address) — so a marker an agent leaves on disk can
be checked to name *this* run. That matters: a run's copy-back never
propagates a deletion, so a marker from an earlier run rides into every later
sandbox.

The same holds inside one run: a file a failed attempt or an earlier agent
left is still there when a retry is checked. `FOLDRUN_STEP_ATTEMPT_ID` tells
them apart. It is new each time an agent's work starts over (a `retry:`, an
`on-fail:` rescue, a `loop:` cycle, a re-run the platform makes in a fresh
sandbox), different for every agent in the run (`3 · writer` and `5 · writer`
are two), and the same for the agent's
scripts, its shell and its `verify:`. A secret cannot take its name. Have the
agent stamp its proof with it, and check the stamp (the `test -n` keeps a
missing id from passing as equal to a missing file):

```markdown
2. [[publisher]] — Publish the draft, then write $FOLDRUN_STEP_ATTEMPT_ID to project/storage/draft/published.attempt
   retry: 1
   verify: test -n "$FOLDRUN_STEP_ATTEMPT_ID" && test "$(cat project/storage/draft/published.attempt)" = "$FOLDRUN_STEP_ATTEMPT_ID"
```

A run's record shows each agent's last one as `attemptId`.

**A check that ends the run.** A failed `verify:` fails the agent, and then
`retry:` and `on-fail:` have their turn. When the check finds something no
further attempt can mend (the proof is another attempt's, the inputs are
wrong), a shell check says so: it writes one line, the reason, to the file
named in `$FOLDRUN_FAIL_RUN_FILE` and exits non-zero.

```markdown
   verify: test "$(cat project/storage/draft/published.attempt)" = "$FOLDRUN_STEP_ATTEMPT_ID" || { echo "the proof is not this attempt's" > "$FOLDRUN_FAIL_RUN_FILE"; exit 1; }
```

The run then ends as failed: the agent's remaining retries are not used, its
`on-fail:` rescuer is not called, a `?` on its line does not let the run go
on, and no later agent starts. Agents already running beside it finish the
attempt they are on; nothing new starts for them either (no retry, no
rescue, no agent still waiting for its turn). The reason is on the agent's
record in the run as `failRun`. The file is made for each check, so nothing
the agent wrote can be in it; a check that exits 0 ends nothing, whatever it
wrote. An exit code is not used for this on purpose: codes already mean
things to shells and tools. A rescuer owes the same check, and its word
counts the same.

`judge:` is a toolless fast-tier grading call; the other four cost
nothing.

### Delegation

```markdown
2. [[triager]] — decide who should take this
   delegate: enricher, emailer, writer
```

The agent ends its reply with `agent: instruction` lines, choosing only from
the declared set (at most five). The picks run as a fresh group immediately
after, and both the set and the picks are on the record. Choosing nobody is a
normal outcome, recorded as one.

## Flow frontmatter

The shared header has four fields. `name` defaults to the file or folder
name, and `cloudagent check` warns if a declared name differs. `description`
says what it does and when to use it. `owner` defaults to the project’s
owner, then the organization’s. `metadata` is a YAML map of your own keys. File
views and API responses can show it, and the runner ignores it.

In the dashboard's Text view, type a frontmatter field, an indented step
option or `[[` to see the choices at the cursor. For example, `context:`
offers `all` and `inputs`, and `on-fail:` offers an agent link. For local
editors, see [Frontmatter in your editor](checks.md#frontmatter-in-your-editor).

| field | |
|---|---|
| `name` | the flow's identity |
| `description` | what it is for |
| `owner` | the person who answers for it — an email or a name; unset, the project's `owner:`, then the organization's |
| `trigger` | how it starts — see below |
| `schedule` / `timezone` | 5-field cron, and the zone it fires in — which is also the calendar every agent in this flow works to (see below). On CloudAgent's cloud two fires are [at least 60 minutes apart, unless your plan allows less](budgets-and-billing#plan-limits) |
| `at` | ISO 8601 instant, for `trigger: once` |
| `after` / `on` | the flow to chain on, and whether on `completed` (default), `failed`, `blocked` or `any` |
| `path` | the `storage/` prefix to watch, for `trigger: storage` |
| `url` / `every` | what to poll and how often (default 15m), for `trigger: watch`; for `trigger: websocket`, the address to hold open (`wss://…`, or `https://…` with `protocol: sse`) |
| `protocol` / `headers` / `query` / `protocols` / `send` | `trigger: websocket` — `websocket` (the default) or `sse`; headers and query values sent when it connects (a secret as `${NAME}`); WebSocket subprotocols; messages written once each time it opens — see [Held connections](#held-connections) |
| `signature` / `signing_secret` | `standard` ([Standard Webhooks](https://www.standardwebhooks.com)) \| `github` \| `stripe` \| `slack` \| `hmac`, and the NAME of the vault entry to check it against — never the value (`cloudagent check` warns: [secret/signing-secret-value](checks#secret-signing-secret-value)) |
| `hooks` | `trigger: webhook` — delivery hooks (`on: webhook.before`) that answer at the door before any run: refuse, reply as the sender expects (a URL check, a signature, XML), or start — see [Delivery hooks](hooks#delivery-hooks) |
| `delivery` | `trigger: webhook` — `body` (the default) hands the first agent the body; `file` also hands it the whole request (method, URL, headers, exact bytes) at `inputs/webhook.json`, for a signature check of your own — see [Checking any sender's signature](#checking-any-senders-signature) |
| `filter` | for a `webhook`, `email`, `flow`, `storage` or `websocket` trigger: the fields a delivery must have to start a run — see [Which deliveries start a run](#which-deliveries-start-a-run) |
| `model` / `effort` | defaults for any setting an agent leaves unset |
| `budget` | USD per run — a number, or `unlimited`; unset is none. Once a run has spent it, the run asks a person before it starts its next group: continue once, continue with more, or stop ([a run's budget](#a-runs-budget)). An agent already started finishes |
| `compute` | what one run's agents may hold together at once — `{ vcpu: 2, memory: 4Gi, disk: 20Gi }`, any of them. The top-level flow caps each sandbox and sets the run's shared pool within the project and organization caps. A called flow's cap applies to each of its sandboxes, which share the top-level run's pool. If the remaining pool is full, an agent waits for room ([four levels](budgets-and-billing#compute-at-four-levels)) |
| `size` | An existing flow-level class ceiling (`small`, `large`, `heavy`) still applies. Use `compute:` to set caps in units directly. |
| `overlap` | `skip` or `queue` when a run is already live |
| `issues` | `stay-open` (the default: a person resolves this flow's [issues](runs#issues)) or `auto-close` (a run that goes fine closes them) |
| `priority` | `high`, `normal` or `low` — where this flow's runs stand in the queue against everyone else's |
| `idempotency` | the header (or `body:<field>`) that identifies a delivery, so the same one twice is one run |
| `throttle` | the least time between two runs of this flow |
| `debounce` | how long a burst of events must go quiet before it becomes one run |
| `catchup` | `last` (default) or `none` — what a schedule does about a fire the platform slept through |
| `disable_after` | consecutive failures after which this flow stops firing |
| `pause_when` | a marker (`DONE`, `NOTHING LEFT`): when an agent's reply in the flow's latest run leads a line with it, the schedule and every other trigger stop firing the flow, and you are told once — for a flow whose job can finish. Worked out from that run, so nothing needs un-setting: run the flow by hand when there is new work, and a run that does not say the marker resumes it. Test runs and stopped runs do not count |
| `sla` | how long a run is expected to take; past it, one notification |
| `approvers` | who may decide this flow's gates — addresses, or `admins` |
| `approve_within` | how long a gate waits before the run is rejected |
| `live` | `true` to make this flow's runs real where the platform would otherwise make them [test runs](runs#test-runs): as an eval's subject. Only ever an opt-out of the safe default |
| `a2a` | serve this flow to outside agents over A2A 1.0 — `{ publish: true, name?, description?, examples?, public_card?, input?, accept_risk? }`: the agent card's name, description and example requests (else the flow's own), `public_card: true` to let the card be read without a key, `input` a JSON Schema the request's data part must match, and `accept_risk` the agents an admin accepts holding a secret while they can run code (without it such a flow is not published — [A2A](a2a#secret-and-code-accept_risk)). A caller still needs an A2A key that names the flow; a block `cloudagent check` cannot read publishes nothing. Changing it needs `project:manage`. See [A2A](a2a) |

Every duration here is written the way `wait:` is — `45s`, `10m`, `2h`, `3d`,
or bare seconds — and capped at thirty days. A duration under a second
counts as one second.

### `timezone:` — the clock the agents work to

`timezone:` is one value doing two jobs: the cron fires in it, and every agent
in the flow works to it. `TZ`, the date the agent is told, and `$FOLDRUN_DATE`
in its scripts and its `verify:` shell all follow it — so a flow scheduled at
08:00 Sydney writes files stamped with the Sydney date, not the container's.

It resolves nearest-wins, and each level inherits the one above unless it
says otherwise:

```
agent frontmatter → this flow's timezone: → project AGENTS.md →
organization AGENTS.md → FOLDRUN_TIMEZONE → UTC
```

An agent that names its own zone overrides the flow's, for its own work only.
The value is either an IANA name (`Australia/Sydney`) or a plain fixed offset
— `UTC+10`, `GMT-5`, `+10:00`, `-05:30`, or a bare `UTC`:

```yaml
timezone: UTC+10
```

`cloudagent check` refuses anything else. A bad value that reaches a run never
fails an agent: the agent falls through to the next level and says once, in the
trace, what it could not read and what it used instead.

### Triggers

On the dashboard, the project's **Flows → Triggers** tab has **New trigger**: pick a
flow, then say how it starts (manually, on a schedule, or when a URL is
posted). A flow whose trigger is one of the others below is set in its file;
the dialog says so and links to the flow. An editor or above sees the button.

| `trigger` | starts when | input |
|---|---|---|
| `manual` (default) | a person clicks Run, `cloudagent invoke`, or an API call | optional task |
| `schedule` | the cron matches | none |
| `once` | the instant in `at:` passes — fires once | none |
| `webhook` | an HTTP POST reaches the flow's hook URL | the request body |
| `email` | a message arrives at the flow's inbox URL | from, to, subject, text |
| `flow` | the flow in `after:` settles the way `on:` says — `completed` (the default), `failed`, `blocked` or `any` | that run's id, status, verdict, summary, result |
| `storage` | a file lands under `path:` | the paths and who wrote them |
| `watch` | the content at `url:` changes | the new content |
| `websocket` | a message arrives on the connection the platform holds to `url:` | the message |
| *(composed)* | another flow reaches a `[[flow:name]]` line | the previous group's results |

`on: completed` does **not** fire after a run whose verdict is `BLOCKED`: a
follow-up to a publish that refused itself should not run as if the publish
had happened. Write `on: blocked` for the flow that should react to exactly
that, or `on: any` for both.

A flow may not chain on itself. First sightings for `watch` record without
firing, and a `once` instant more than six hours gone at first sighting is
recorded and never fired. A watched page that cannot be read (the site refuses,
or the address is wrong) starts nothing: the flow's trigger log says why, and it
is tried again at the next `every:`.

### Held connections

`trigger: websocket` turns a stream someone else serves into runs: the
platform opens the connection when the flow is deployed, holds it, and each
message that arrives starts a run with the message as its body.

```yaml
trigger: websocket
url: wss://stream.example.com/ws
headers: {authorization: "Bearer ${FEED_TOKEN}"}
query: {channel: trades}
protocols: [v1.feed]
send:
  - {op: subscribe, args: [trades]}
filter: {type: [trade]}
overlap: queue
```

`protocol: sse` reads a server-sent event stream (`text/event-stream`) at an
`https://` address instead; `protocols:` and `send:` are a WebSocket's and
are refused there. The fields are the [WebSocket tool's](tools#websocket--a-live-connection-as-a-tool)
and are opened by the same client, with the same rules about which
addresses may be reached:

- A secret goes in `headers:` or `query:` as `${NAME}`, never in `url:`,
  and only over `wss://` (or `https://` for SSE). Plain `ws://` and `http://`
  are allowed with no secret, as the tool allows them. A secret bound to
  sites (`cloudagent secrets sites`) is sent only to those.
- `send:` is a message or a list (a map is sent as JSON), written each time
  the connection opens — a subscribe, a hello. At most 10, 16 KiB each.
- One server copy holds each flow's connection, whatever the number of
  copies. Lost, it reconnects with a growing wait (from 1 s to 5 min, with
  jitter, back to the start once it has stayed up a minute); an SSE stream
  resumes with `Last-Event-ID` from the last event handled, also when
  another copy takes the connection over (a deploy), and honours the
  server's `retry:`. The stream is its `url:`, `query:` and `headers:` as
  written: a changed secret value keeps the place, while a changed address,
  query or header is another stream and starts from its live edge.
- Each message goes through `filter:` exactly as a webhook body does (an
  SSE event is `{event, id, data}`, with `data` read as JSON when it is),
  then `idempotency:`, `throttle:`, `debounce:`, `disable_after:` and
  `overlap:` as usual.
- Bounds, the same on every platform: a message at most 256 KiB (a larger
  WebSocket message closes the connection, which reconnects; a larger SSE
  event is dropped and shown as the last error); at most 600 messages a
  minute (past it the connection is closed and opened again after the
  wait); at most 30 runs a minute started per flow, and at most 20
  messages waiting to become runs, one at a time (past either a message
  starts nothing and the **Flows → Triggers** tab lists it as throttled — nothing
  queues without bound).
- A secret's value that the far end sends back in a message is replaced by
  its name before the run, the filter or the log sees it. A secret shorter
  than 4 characters is refused for this trigger: too short to tell apart.
- Deploying a changed flow replaces the connection; removing the flow or
  changing it to another trigger closes it; a changed secret value
  reconnects with the new one.

The connection is charged for the time it is open, at the platform's price
per connection-hour (`pricing.trigger_socket_hour` in the operator console),
from the organization's credits. **A platform with no price set does
not sell it**: `cloudagent check` and `cloudagent deploy` warn
[config/socket-not-priced](checks#config-socket-not-priced), and no
connection is opened. An organization that cannot pay is refused the same way
until it can.

The flow's trigger card and the **Flows → Triggers** tab show each connection as the
platform last saw it: connected, reconnecting and when it tries next,
refused and why (not priced, no funds, a field or a secret it cannot fill),
messages and runs, and the last error with secrets masked. `cloudagent
triggers` prints the same, and `GET …/triggers` returns it as `sockets`.

### Checking any sender's signature

`signature:` checks at the door, before any run:

| `signature:` | the sender signs | headers |
|---|---|---|
| `standard` | to the open [Standard Webhooks](https://www.standardwebhooks.com) spec — Svix and every sender built on it (Resend, Clerk, Supabase…), and CloudAgent's own [notify webhooks](notifications#verifying-a-delivery) | `webhook-id`, `webhook-timestamp`, `webhook-signature` (`svix-*` too) |
| `github` | `sha256=` hex HMAC of the body | `X-Hub-Signature-256` |
| `stripe` | `t=…,v1=…` over `"<t>.<body>"` | `Stripe-Signature` |
| `slack` | `v0=` over `"v0:<ts>:<body>"`, and the `url_verification` challenge | `X-Slack-Signature` |
| `hmac` | hex HMAC-SHA256 of the body — for anything you sign yourself | `X-Signature` |

All of them use HMAC-SHA256 and, where the scheme has a timestamp, refuse
one more than five minutes off. For `standard`, store the sender's
`whsec_…` secret as it is given: the part after `whsec_` is the base64 key,
as the spec says; any other value is used as its own bytes.

```yaml
---
trigger: webhook
signature: standard
signing_secret: ${RESEND_WEBHOOK_SECRET}
---
```

A sender that signs its own way — Twilio, Shopify, a partner's own scheme —
needs no rule inside CloudAgent either. Check
those with a [delivery hook](hooks#delivery-hooks): your code at the door,
before any run exists, that refuses a forgery, answers the sender as it
expects, or starts the run.

```yaml
---
trigger: webhook
hooks: [twilio-signature]
---
```

The same hook answers a sender that checks its URL with a GET first and
expects a challenge back; without a delivery hook a GET is refused.

`signature:` and delivery hooks go together: the signature is checked
first, then the hooks decide what the sender hears and whether a run starts.

**`delivery: file`** is for code that must run inside the run: the first
agent is also handed the whole request (method, public URL, the sender's
headers, exact bytes) at `inputs/webhook.json`.

```json
{
  "method": "POST",
  "url": "https://api.cloudagent.ir/v1/inbound/webhook_…",
  "headers": { "content-type": "application/x-www-form-urlencoded", "x-twilio-signature": "…" },
  "body": "Body=hi&From=%2B15550001&MessageSid=SM1"
}
```

`body_base64` is added with the exact bytes when they are not UTF-8. The
file is held for the run like any [input](runs#inputs), counted in the
project's storage while the run is kept and gone when it is deleted; runs
need an isolated executor (docker or Kubernetes) to be handed files. It
holds the sender's exact URL. Anyone who can read the file can reuse a
credential carried in that URL. To keep the credential out of the file, use `headerPath` and send the token in the
`X-Foldrun-Token` header. A `?token=` query parameter is saved in the file. A check there runs after the run has started; a delivery hook is the
place for one that must stop a forgery before anything runs.

### Which deliveries start a run

`filter:` says which deliveries are this flow's. A GitHub hook for pull
requests posts for drafts, bot pushes and label changes alike; without a
filter each one is a run whose first agent only says "not this one". With
one, a delivery that does not match starts nothing — no sandbox, no model
call — and the **Flows → Triggers** tab lists it as *did not match the filter*, with the
condition that held it back.

```yaml
trigger: webhook
filter:
  action: [opened, reopened]        # any of these values
  pull_request:
    draft: false                    # exactly this value
    base:
      ref: { starts_with: release/ } # text tests: starts_with, ends_with, contains
  sender:
    type: { not_in: [Bot] }         # none of these
```

What it is matched against depends on the trigger:

| trigger | the fields |
|---|---|
| `webhook` | the request's JSON body — a body that is not JSON matches no filter |
| `email` | `from`, `to`, `subject`, `text` |
| `flow` | `run`, `flow`, `status`, `ending` (`completed`, `failed` or `blocked`), `verdict`, `summary` |
| `storage` | `by` (who wrote), `paths` (the files that landed under `path:`) |

A flow for the videos put in one folder, and nothing else:

```yaml
trigger: storage
path: inputs/                        # only this folder of storage/
filter:
  paths: { ends_with: [.mp4, .mov] } # only these kinds of file
```

The rules, all of them:

- Every key must match. A nested map matches the nested field.
- A list is the values allowed — any of them. A plain value is the one value.
- An operator map says it explicitly: `in`, `not_in`, `exists` (`true` or
  `false`), and the text tests `starts_with`, `ends_with` and `contains`.
  A text test takes one text, or a list any of which will do.
  There are no regular expressions: a sender controls the body, and a
  pattern it could make backtrack has no place before a run starts.
- In a storage trigger's `paths`, a file ending is the same in capitals: `ends_with: .mp4`
  matches `VIDEO.MP4` too. Every other text keeps its case.
- Strings compare exactly and case-sensitively; numbers numerically (`1`
  equals `1.0`; the text `"1"` does not); `true`, `false` and `null` as
  themselves.
- A missing field fails a value, `in` and the text tests, and passes
  `not_in`. `exists: false` passes only when it is missing.
- A list in the delivery: a nested map matches when any element does;
  `in` when any element is allowed, `not_in` when none is.
- It fails closed. A filter `cloudagent check` cannot read is a check error,
  and if one reaches the platform it matches nothing — a typo holds
  deliveries back instead of letting all of them through. At most 10 levels
  deep, 64 conditions, 32 values in a list.

A filtered delivery counts toward nothing: not `idempotency:`, not
`throttle:`, not `debounce:`, not `disable_after:`. A paused organization or
project is still told it is paused first. `filter:` on a `schedule`,
`once`, `watch` or `manual` flow does nothing, and `cloudagent check` says so.

Try a delivery without sending one: the project's **Deliveries** page,
under *In* in its sidebar, has a **Test filter** box for each filtered flow, `cloudagent flow filter <flow> --payload body.json`
reads the local file (add `--to <project>` for the deployed one), and the
API is `POST …/flows/<flow>/filter { payload }`.

### How many of those starts are real

A trigger says what happens. These four say how much of it becomes a run,
and each is a literal in the flow file rather than anything the platform
decides on your behalf.

`idempotency:` names where the delivery's own identifier lives — a request
header (`idempotency: x-github-delivery`) or a top-level field of a JSON
body (`idempotency: body:message_id`, case-sensitive, a scalar). One
identifier starts one run, however many times and however many copies at
once the sender sends it: the run itself is the claim, made under an id
derived from the identifier, so a second copy finds it and is answered
`200` with `started: false`, reason `duplicate` and the run it made —
for as long as that run is kept (with a database, a run you delete is
not started again; a single machine without one starts it again once
thirty days have passed).
A start that fails makes no run, so the sender's retry starts it. It
is a **name**, never an expression: nothing is computed, combined or
nested. `trigger: webhook`, `trigger: email` and `trigger: websocket`
carry a delivery to read one from (an event stream's `last-event-id`).
`idempotency:` cannot be combined with `debounce:` (`cloudagent check`
says so as `config/idempotency-with-debounce`, and the deploy refuses
the flow): a delivery folded into a burst has no run of its own to be
found by. A GitHub-signed webhook dedupes by default, so it needs
`idempotency: none` to debounce.

`throttle: 15m` is a floor between runs. A trigger arriving inside the
window is dropped and logged. Every run resets the window, including one a
person started, because the window is about how often the work happens.
The window starts with the run: a trigger whose start fails gives the
window back, and one that arrives while another is being started waits
for that start's answer rather than being dropped for a run that may not
happen.

`debounce: 2m` waits for the burst to stop. Each event pushes the moment
out; when the events stop for the whole window, one run starts with the
**last** event as its task and a note saying how many collapsed. A deploy
that writes forty files under a watched prefix is one run, not forty.
A burst's run is started once even if the platform stops part way, and
a start that fails for a reason that may pass is tried again on the
next tick; a refusal (no funds, a paused project) drops the burst and
says so. An event that arrives while a burst is being started is kept
for a burst of its own, and an event that arrives just as a burst was
due moves its deadline as any event does. A flow with `overlap: skip`
drops a burst that comes due while one of its runs is live, as it drops
any other start then.

A burst runs the flow as deployed when it fires. If a deploy since its
last event changed what a delivery must pass at the door (`signature:` or
its secret's value, `filter:`, `idempotency:`, `delivery:`, a delivery
hook or its code, or which hooks are start hooks), the burst is dropped
and its trigger log says so: its deliveries never passed the new checks.
A deploy that changes only the flow's lines runs them.

`catchup:` is what a schedule does about a fire that happened while nothing
was running. `last` — the default, and the behaviour that always applied —
makes one run for however many were missed. `none` skips it and waits for
the next real occurrence, for a desk whose 07:00 report is worth nothing at
11:00. A fire under a minute and a half late is never a make-up run; that is
a tick running slightly behind.

`disable_after: 5` stops firing a flow whose last five automatic runs all
failed, and sends one notification saying so. It is worked out from the runs
themselves rather than stored as a flag, so it clears itself: run the flow by
hand after a fix and one success is enough. A run a person started counts
only when it succeeds; its failure is a test, not a verdict. A run someone
stopped is not a failure of the flow either, so bulk-stopping runs after a
bad deploy never switches flows off.

A flow that has **never completed a run** has two rules of its own. Its
trigger does not start it while [a secret it needs is not
set](secrets#before-a-flows-first-run). And without a `disable_after:`, three
automatic runs in a row that fail at the same step with the same error
(ids, temporary paths and numbers aside) switch it off, the same way and
with the same notice: fix it and run it once by hand. A failure on CloudAgent's
side, or an empty balance, does not count. Once a run completes, only
`disable_after:` applies. A flow whose older runs are no longer kept counts
as one that has completed a run.

`sla: 20m` is an expectation, not a limit. A run still going well past it is
reported once and **left running**: the platform sets no clock of its own,
and a slow run may still be doing the work. What to do about it is yours.

### Who answers a gate

`approvers:` is the list of email addresses that may decide this flow's
gates, or the single word `admins` for anyone at admin or above. Unset, the
existing rule applies: anyone who can run the project can answer.

Whatever the list says, **nobody approves a run they started themselves**. A
gate exists so a second person looks, and a run someone kicked off and then
waved through is a gate that never happened. Rejecting your own run is
always allowed — stopping something needs no second opinion. An `ask:` step
is a question, not a sign-off, so the person who started the run may answer
it, unless `approvers:` leaves them out. **Working alone?** While you are your
organization's only member there is no second person, so you approve the runs
you start yourself; an `approvers:` list still holds. The rule is back the
moment someone joins. When one step both asks and needs
approval, it stays a second person's. An API key
carries a role but no address, so a key passes this rule and only an
`approvers:` list constrains it.

The same rules decide a call a `tool.before` hook holds while an agent works, with
`can: [ask]` ([hooks](hooks#ask-a-person)), with one more: a key made by hand
cannot decide it, only a person (signed in, or their own `cloudagent login`).
Use `!` when the decision can be made before the agent starts (the run parks,
free); a hook's ask when it depends on the exact call (the sandbox waits,
billed). An `agent.before` hook may ask too: then the agent does not start and
the run parks, free, as at a `!` ([hooks](hooks#ask-before-an-agent-starts)).

`approve_within: 2d` stops a gate waiting forever. The deadline is stamped
when the gate opens, not when the run started, so it means two days from
being asked. Past it the gate is **rejected** and the run fails, which is
the only safe way for a clock to answer a question a person was asked.
Unset, a gate waits indefinitely, which remains the default.

**One answer per gate.** Each time an agent stops at a gate, that opening
gets an id of its own (`gate.id` on the agent in the run, `sg-` and 16
hex characters; `cloudagent approvals` prints it). The first answer to it
wins, whoever gives it: a person on the dashboard, the CLI, the API, an
emailed link, or the `approve_within:` clock. A second answer to the same
opening is refused with `409` ("already answered — approved by …") and
changes nothing, so an approval never undoes a rejection or an expiry that
came first. Name the opening (`cloudagent approve <run> --gate sg-…`, or
`gate` on `POST …/approve`) and the answer reaches only it: if the agent
has stopped at the gate again since (a loop, a rerun of the group), the old
id decides nothing. The dashboard and the CLI name it for you. A `wait:
event` has no gate id; its event or a person releases it as before.

### Cost and overlap

#### A run's budget

`budget: 5` is a checkpoint, not a kill switch. Before each group starts,
the run compares what it has spent with its budget; once it has spent it,
the run **pauses and asks** a person before that group's agents start,
instead of failing. An agent already started always finishes: the run's
budget never stops an agent mid-turn and is never split between agents.

What counts as spent: every agent's model tokens at the list price, before the
margin (so the credits charged for them can be more), whoever
pays for them (the plan, the wallet or the organization's own key), the second
model's, and on the platform the sandbox seconds and traffic behind them.
Tools the gateway charges on their own (`web_browse`, `docs_read`) and an
agent cut off before it reported its cost are not in it yet. Because it is
checked between groups, a run can end above its budget: a fan-out started
together, or a last group that crosses it (the run's last line says so).

Where the platform shows money in credits (`billing.credits_per_usd`, 100
when 1 credit is $0.01), the gate, the run page, `cloudagent approvals`, the
inbox and the mail show the budget and what was spent in credits, and a
raise is typed in credits. The amount is kept in dollars: `budget:` in the
file, `budget` and `raise` on the API, and `--budget` are USD.

The pause is a **budget gate**: one question for the whole group it holds
(twenty `each:` items are one answer), shown on the run page, in
`cloudagent approvals`, the inbox and a `notify:` mail (`reason: "budget"`,
with no approve link: the gate is answered on the run page or the CLI).
Three answers:

- **Continue once** — the held agents run; the budget stays, so the next
  group asks again if the run is still over it.
- **Continue with more** — the budget becomes what has been spent (or the
  budget, if higher) plus the amount (in credits where they are shown), kept
  in whole cents.
- **Stop** — the held agents are skipped and the run fails, kind `budget`
  (`over budget — $x spent of the run's $y budget; stopped at the budget
  gate …`). No `on-fail:` runs and nothing is retried.

A gate takes one answer: the first to land holds, and any other (a second
person, the deadline below) is refused with `409`.

`approve_within:` applies to a budget gate too: past it the gate is a stop.
`approvers:` decides who may answer; the person who started the run may
answer its budget gate (it is their own cap). A budget gate opens before an
`approve:`, `ask:` or `wait: event` gate in the same group; that gate opens
once the money is answered.

Set a lower budget for one run with `budget` on `POST …/flows/<flow>/run`,
`cloudagent invoke <flow> --budget 3`, `cloudagent run <flow> --budget 3`, or the
**Run with…** dialog. Leave it blank or omit it to inherit the flow’s ceiling.
A request to raise or remove the budget returns 400. A local `cloudagent run`
asks at the terminal and stops at the gate if nobody can answer. Inside a
`[[flow:…]]` line the parent run’s budget is the one that counts.


The budget is your own cap, beside the money path: your credits still pay for
every call, and with none left you are still offered a way to add some. The project's and the organization's caps over time still
apply on top.

An agent's own `budget:` — the most it may spend in one run — still stops
the agent mid-turn when its turns cross it, shared among that agent's
instances running at once.

`overlap:` decides what a new fire does while a run of the same flow is live.
`skip` consumes the occurrence — a cron refiring over yesterday's long run
almost never means "run two". `queue` starts it but holds it until the live one
finishes. Unset, runs may overlap.

`priority:` decides where the flow's runs stand when the platform has more
runs than slots. Organizations take turns first, weighted by lane (see [Budgets
and billing](budgets-and-billing)), and among runs level on that, `high` goes before `normal` (unset) and `normal`
before `low`. It adds to the organization's lane, so a high flow on a low organization
is normal. The organization's `concurrency:` still bounds how many of its runs are
live at once.

## Grouped by job

A flow's frontmatter may group its fields by the job they do:
`governance:` (`owner`, `approvers`, `approve_within`, `budget`, `priority`),
`guardrail:` (`throttle`, `debounce`, `overlap`, `disable_after`, `live`) and
`observability:` (`issues`, `sla`). It reads exactly as the same fields at
the top; a field written both ways is refused. The rules on a flow line stay
under their line. See [The four jobs](four-jobs).

## Model resolution

Each setting is independent. The agent's own `model:` or `effort:` wins.
The flow's frontmatter fills in whatever the agent leaves unset, followed by
the project and organization `AGENTS.md` defaults. If none sets a field, CloudAgent uses
its default model or the model's default effort.

```markdown
---
model: sonnet
effort: low
---

1. [[writer]] — Draft the report.
   verify: contains: Sources
   retry: {times: 3, model: [sonnet, opus], effort: high}
```

If `writer` sets `model: haiku` and leaves effort unset, the first attempt
uses Haiku with low effort. The first retry uses Sonnet and the next two
use Opus, all with high effort. Each attempt is priced on the model it uses.
The run shows where each setting came from and names the next model when it changes.

Use `retry: 2` to repeat the normal settings. In a one-line mapping, `times`
is required (1–5). Both `model` and `effort` are optional. A single model
applies to every retry. A list starts with the first retry and its last
entry repeats. On the canvas, choose **Retry** to set these fields.

Since 16 Dec 2026, a numbered line's old `model:` and `effort:` options are
ignored. To migrate `model: [haiku, opus]`, put `model: haiku` on the agent.
Use the flow's frontmatter only if you want the new default to reach every
agent in that flow that leaves the setting unset. This applies independently
to model and effort. Keep the line's existing retry count as `times`. For example, if it had `retry: 3`, write
`retry: {times: 3, model: opus}`. If the step never retried, leave retries off
and move only the initial model or effort setting.

An agent's model and effort apply wherever that agent is used. To keep a
setting specific to one step, give that step a dedicated agent with the
setting. See [migration warnings](checks#config-removed-field).

## The flow page

Open a flow from the project's Flows list (`/dashboard/<project>/flows?flow=<name>`) and it is one page: the flow, then its
runs and settings. **Visual | Text** switches between two views of the same
file, with one shared undo. **Text** is the file in the code editor, the
flow grammar highlighted and `cloudagent check`'s findings on their lines; it
saves through the same checked write as any file. **Visual** draws the flow
as a **spine**, read top to bottom: what starts it, then each numbered place
in order, named the way the CLI's `--at` names them (`3 · writer`; `3a · writer` and `3b · writer` when the same agent has two
cards in one place). Agents that run
together share a bracket, a route shows its labelled exits, a loop a return
rail over what it repeats, a rescue a dashed branch under the card it takes
over from.

- **+** before, between and after every place opens the picker: an agent of
  the project, **New agent…**, or a shape — **Route by outcome** (a deciding
  agent and where each outcome goes), **Run together**, **Run for each
  item** (each line, item or CSV row), **Run another flow**. Type to search;
  ↑/↓ and Enter choose.
- **New agent…** opens a sheet that writes the agent's own file
  (`agents/<name>/agent.md`: its role, model and tools) and then its line in
  this flow. A retry after a failure redoes only what did not succeed; a
  name already taken offers that agent instead.
- A card opens the agent's **rules in this flow**: its instruction, the
  behaviors it has, and **Add behavior** — every rule a flow line takes,
  found by what it does, in Control, Quality and failure, People and timing,
  Execution, and More options. **Save to this flow** writes them as one
  edit, so the diff is exactly what changed and one undo takes it back.
- The card's menu: **Add agent alongside…**, **Move…** (or drag; routes and
  loops stay where they are), **Edit agent definition…** — the agent's own
  file: role, model, tools, sub-agents and the agents it consults, saved
  with its own button (every flow that uses the agent gets the change, and
  the sheet says which before it writes) — and **Remove from flow**.
- **Show last run** (or the run in progress) lays a run over the spine: a
  status per agent, followed live while it runs. A status opens what that
  agent was given and what it answered, and the way to the whole trail on
  Runs.

Nothing about the drawing is saved: each change to the flow is an edit of
its markdown, refused when the flow file changed since the page read it, and
the spine is read again from the file. The agent sheet writes the agent's
own file key by key, as `cloudagent agent link` does. The same edits from a terminal: `cloudagent flow add`,
`cloudagent flow set <flow> --at <n|agent|agent#n|"n · agent"> key=value …`
(every rule the rules panel writes, `instruction=` included), `cloudagent flow
move`, `cloudagent flow rm`, and `cloudagent agent link <agent> --model <name>` (or
`--subagent`, `--consult`, `--can-ask`) for the agent sheet
([CLI reference](cli)).

## Patterns

Open **+** between groups, or **Add first step** in an empty flow. Choose a
pattern, then check the diagram and expand **Markdown** to see the exact edit.
Saving adds one undo entry. The same patterns use the flow Markdown below.

| Pattern | When to use it | Markdown |
|---|---|---|
| Route by outcome | Choose one branch using the preceding group's output or a new deciding agent. The first matching case runs. With no match, run the explicit fallback or skip the branch group. | One number shared by the branches, each with `case: MARKER`, and optionally one `else: true` |
| Run together | Run independent assignments in parallel before continuing to the next group. | `2. [[writer]] — draft the answer` and `2. [[checker]] — check the facts` |
| Run for each item | Process text lines, an upstream JSON array, or rows in a CSV. At the start of a flow, use a CSV path. The default cap is 10. | `each: lines`, `each: items` or `each: rows of project/storage/input.csv`. Set `max:` for the cap and `parallel:` for concurrency. |
| Review and repeat | Revise a draft based on a review until it passes or runs out of attempts. | Writer and reviewer in successive groups, with `loop: 2` and `until: APPROVED` on the reviewer |
| Compare answers | Ask two to four candidates to answer independently, then have a judge pick one or combine the best parts using a rubric. | Candidates share a group number. The next numbered line names the judge and gives the rubric and deliverable. |
| Use a fallback agent | Let another agent take over a step if it fails. | `on-fail: [[fixer]]` on the protected step |
| Require approval | Pause the next group until a person approves it, including any parallel siblings. | `2! [[publisher]]` |
| Ask a person | Give a person's answer to an agent before it runs. | `ask: What should we cover?` on the receiving step |
| Wait | Defer a group by a duration or until somebody resumes the run. | `wait: 30m`, `wait: until publish_at` or `wait: event` |
| Run another flow | Call an existing flow at this position. | `2. [[flow:digest]]` |
| Run a command | Run a one-line shell command in the selected agent's sandbox without a model call. | `run: node workspace/scripts/check.mjs` under that agent |
| Choose workers | Let a coordinator assign work to zero or more members of a fixed roster of up to five agents. | `delegate: [[researcher]], [[writer]]` on the coordinator. Add a following agent line for optional synthesis. |

### Review and repeat

```markdown
1. [[writer]] — Draft the answer.
2. [[editor]] — Check whether every claim has a source. If it passes, write "APPROVED" on a line of its own. Otherwise give specific feedback for revision.
   until: APPROVED
   loop: 2
```

Pass 1 starts with the normal flow inputs. On later passes, the writer
sees “Your last result was sent back by [[editor]] (round 1 of 2). It
said:” followed by the critique and, when available, the writer's own
previous draft in the same prompt block. When the reviewer sends the draft
back, the feedback is saved as `loopNotes` on the writer step's run record. The critique and draft each fit
within 8,000 Unicode code points. A fallback that takes over a failed
revision gets the same notes. A `run:` command can read the critique
from `$FOLDRUN_LOOP_NOTES_FILE`. Steps with `context: inputs` receive
neither the critique nor the draft.

The reviewer then reads the revised draft. Two extra cycles allow up to
three passes. The flow fails if no pass produces the marker on its own
line.

### Compare answers

```markdown
1. [[writer]] — Draft a concise answer.
1. [[writer]] — Draft an answer with a worked example.
2. [[editor]] — Prefer accurate answers with clear supporting evidence. Pick one candidate and return its answer, identifying the slot you chose.
```

Here the judge sees `Candidate 1 (writer)` and `Candidate 2 (writer)`:
an agent that runs twice gets a separate slot for each answer. Different
agents are labeled the same way, by slot, such as `Candidate 1 (writer)`
and `Candidate 2 (analyst)`. The judge receives the completed candidates' results when the
group succeeds. A required candidate failure stops the flow.

### Choose workers

```markdown
1. [[triager]] — Decide which follow-up tasks are needed and assign them.
   delegate: [[researcher]], [[writer]]
2. [[editor]] — Summarize the chosen workers’ results, or explain what the coordinator decided if none ran.
```

The coordinator chooses who runs and assigns each worker an instruction.
The chosen workers run before the synthesis step. Synthesis receives their
results, or the coordinator's result with a note that no workers were selected.

## Editing on the canvas

This is the earlier canvas; the dashboard now shows [the flow page](#the-flow-page)
above. The terminal commands at the end of this section are current.

The dashboard's Flows page lists each flow **collapsed**: its name, file,
trigger and schedule, how many agents it calls, the last runs and what they cost, Run flow,
and a count of what `cloudagent check` flags. Click the name to open it (Expand
all / Collapse all sit by the search); a flow whose check has errors starts
open, a search opens the flows it matches, `#flow-<name>` in the URL opens that
one, and each viewer's open or shut is remembered in their browser. Open, it
shows each flow on a **canvas**: the trigger, then
one column per group, left to right, the agents of a group stacked in their column.
`case:`/`else:` branches are labelled edges, `loop:` is an arc back to the
group before, `on-fail:` a red dashed line to the rescuer, a `[[flow:x]]` line
a dashed node, and a fan-out agent a stack. Under each agent hangs its
organization: sub-agents (`subagents:`) on solid lines, consults (`agents:`) on dotted
ones, plus the model, the tool count and whether it **may ask you** (`ask` in
`tools:`). Problems `cloudagent check` would report sit on the node they are about.

The layout is worked out from the markdown every time — nothing about
positions is saved. Dragging an agent into a column runs it beside the others;
between columns gives it its own group; a move the grammar cannot express (a
`case:` agent first, with nothing to route on) is refused with the reason.
Everything a drop writes is ordinary flow grammar:

| Palette block | What it writes |
|---|---|
| an agent, Chain | a new flow line in its own group where it is dropped |
| Parallel | a new flow line in the group it is dropped on |
| Run another flow | `N. [[flow:x]]` |
| Router | a triage agent, then one group of `case: X` agents and an optional `else: true` |
| Fan-out | `each: lines`, `items` or `rows of <path>`, and `max:` |
| Evaluator loop | `loop: N`, `until: MARKER`, optionally `verify: judge: …` |
| Approval gate | the `!` marker (`approve: true` on a `?` line) |
| Ask a person before | `ask: <question>` |
| Wait | `wait: 30m`, `wait: until publish_at` or `wait: event` |
| Rescue | `on-fail: [[agent]]` |
| Command | `run: <command>` — the line runs a command, no model |
| Orchestrator + workers, Consult | the agent added to `subagents:` / `agents:` in the **agent's own file** |

The last row, and the "may ask you" toggle, edit the agent's own file, which
every flow that uses the agent shares — the canvas says which flows before it
writes. A sub-agent without a `description:` is asked for one first. The
**List** tab is the older card view; the choice is remembered per browser.

To **remove an agent from the flow**, use the × on its node (shown on hover
or focus, always on the selected node), the Delete or Backspace key on a
selected node, or **Delete** in the agent's panel. It asks first, naming the
agent and what else changes: `case:`/`when:` agents after it that will now
route on the group before, the groups that renumber, the other agents in its
group that stay. The flow line and its indented rules go; groups after an
emptied one renumber so there is no gap; prose around the lines stays and the
agent's own file is not touched. A delete that would give `cloudagent check` a new error is
refused. The × on a sub-agent or consult chip removes it from the agent's
`subagents:` / `agents:` the same way, after the same confirm.

### Runs on the canvas, and the controls

A canvas opens fitted to its card once the card is open — the whole flow
across when it fits (a flow of five agents on a laptop-width page), otherwise from
the trigger, to pan — and is as tall as the drawing. Once you pan or zoom, the
view is yours until the page reloads.

While a run of the flow is live, each agent is coloured by where that run is —
pending, running, done, failed, skipped, waiting for you — with how long it
has taken and what it has cost, updating as the run moves. Otherwise each agent
wears the last finished run's status, time and cost in grey. The squares above
the canvas are the recent runs: click one to colour the canvas by it, × to go
back. An agent's record is found by agent and group order, since a run is not
the flow one for one: a fan-out's items and an `on-fail:` rescuer count
towards the agent they came from, and a `[[flow:x]]` line stands for the
nested flow's agents — the agents after it are matched from the end of the
run, so an agent the nested flow also runs is not taken for the one after it.
An agent added since that run has no record and shows none.

| Control | What it does |
|---|---|
| ⋯ on an agent, or right-click | **Run from here** (a new run from the last finished one, earlier agents' results carried — asks first unless that run was a test), **Test this agent alone** (that agent once, with its instruction in this flow, as a test run), **Pause before** (the `!` marker on or off), Duplicate, Copy, Paste after, Fold the parallel group, Delete |
| Duplicate (⌘/Ctrl+D) | a copy of the flow line and its rules, in the same group |
| Copy, Paste (⌘/Ctrl+C, V) | the agent's markdown — its flow line and rules — so it pastes into any flow, here or in another tab; pasted lines go after the selection and keep which of them ran in parallel |
| Undo, Redo (⌘/Ctrl+Z, Shift+⌘/Ctrl+Z) | the last 50 flow edits made on this canvas, each written back as a new revision; refused, and the history cleared, when the file changed some other way since |
| Shift-click, Shift-drag | select several agents: drag them together (onto a column they join it, between columns they become one group), Delete removes them in one edit, Copy copies them |
| ⌘/Ctrl+K | the canvas's commands: add an agent or pattern, run or test-run the flow, go to agent N, fold a group, the minimap, undo. Right after you touch a canvas; elsewhere it is the page's Find |
| M, ? | the minimap (remembered in this browser), the shortcut sheet |
| Fold | a parallel group drawn as one node — a view choice, nothing is written |
| ⚙ Options → Call limits | rows of key and count written as `limits: {web.search: 10, calls: 300}` on the flow line — a key is `web.<action>`, `web`, `calls` or one of the agent's tools, a count a whole number from 1; the node then shows a `limits:` chip |

Starting a live run from the canvas always asks first. No shortcut fires while
you type in a field or an editor.

The same edits from a terminal, written by the same code: `cloudagent flow add
<flow> <pattern>` for a palette block (it prints the diff and refuses one
`cloudagent check` would call an error), `cloudagent flow rm <flow> --at
<n|agent>` for the delete, `cloudagent flow dup <flow> --at <n|agent>`
for Duplicate, `cloudagent flow copy` and `cloudagent flow paste` for Copy
and Paste, `cloudagent flow move <flow> --at <n|agent> --group <g> |
--after <g>` for a drag, `cloudagent flow set <flow> --at <n|agent>
key=value …` for ⚙ Options (every rule a flow line takes, call limits included), `cloudagent flow trigger`
for the trigger picker, `cloudagent flow draft "…"` for Draft with AI,
`cloudagent agent link <agent> --subagent | --consult | --can-ask` (and
`unlink`) for the docks and the toggle, and `cloudagent flow show <flow>` for
the canvas itself, as text. Undo's counterpart is `cloudagent history restore
<path> --id <revision>`. See the [CLI reference](cli).

### Versions

Every file you edit in the dashboard has its saved versions in one place:
the page's **•••** menu → **Versions** — a flow, an agent, an eval, a skill,
a tool, a hook, a knowledge or memory file, the project's AGENTS.md
(Settings) and the organization library's files alike, and the open file in
**Files**. The sheet lists the latest 200 versions — who saved it, when and with what
message — the same list `GET …/history` serves (for example, `GET /v1/organization/tools/history`
for the library; the CLI's `--limit` reaches older ones). Pick one to see how it differs from the file as it is now.
**Restore this version** writes that version's text back as a new version,
`restored <rev> from Versions`, so a restore is undone the same way. It is
refused, and nothing is written, if the file changed after the sheet opened
(a canvas edit in another tab, a deploy): reopen Versions to see the newer
one first. From a terminal: `cloudagent history flows/<file>.md --to <project>`
lists the versions and `cloudagent history restore flows/<file>.md --id <revision>`
restores one; `--library` does the same for a library file
(`cloudagent history tools/<name>/tool.md --library`).

### Run with saved inputs

**Run with…** on a flow's card starts it with a saved input set — a named
task. The sets are markdown in `evals/`: the flow's own
`evals/<flow>-inputs.md`, and every case of an eval that runs this flow
(each already has a `task:`). **Save current as input set** writes the task
you typed into the inputs file:

```markdown
---
name: publish-inputs
flow: publish
inputs: true             # saved inputs, not a test
trigger: manual
---

## rain gauges
task: Write about cleaning a rain gauge.

## weekly
task: |
  This week's round-up.
  * five items at most
```

`inputs: true` makes it a file of inputs rather than an eval: `cloudagent check`
validates the flow it names, but no deploy, Run button or `cloudagent eval` runs
it, because there is nothing to assert. A Test run is the default; a Live run
asks first. From a terminal, `cloudagent invoke <flow> --inputs <name>` sends
the same set.
`cloudagent flow inputs <flow>` lists the sets as the menu does, and
`cloudagent flow inputs save <flow> <name> --task "…"` saves one into the
inputs file — in this folder, or the deployed copy with `--to <project>`.

### Draft with AI

**Draft with AI** (beside New flow) and **Redraft with AI** (on a card) take
a description in words and propose the flow file, plus an `agent.md` for each
agent it needs that the project does not have — existing agents are used by
name. The proposal is checked with the deploy's own checks and the flow lint
`cloudagent check` runs; if they find errors the model is shown them and
repairs once, and anything still wrong is listed beside the files. Each file
is shown as a diff against what is there. **Nothing is written** until you
press Save and confirm; then each file is saved as an ordinary revision.

The model is the project's own Anthropic-format `provider:` when it has
one (a Chat-Completions provider is refused), else the platform's models,
billed to the organization like a run (one ledger line, flow `ai-draft`). A
description is at most 4,000 characters and an answer at most 8,000 tokens.
Drafting needs the editor role.

## What the platform never does

It sets **no clock of its own** — not on an agent, a script tool, an HTTP tool, a
verify command, a consult, or a wait for a person. Every limit that exists is
one written in a markdown file. The run's events say which it is (`timeout:
3000s` or `no timeout`) each time an agent starts.

Three bounds an agent can carry in a flow, one each for money, time and turns:
an agent's `budget:` stops it mid-turn (a flow's `budget:` never does: it
asks before the next group);
`timeout: 15m` stops it at the clock, whether or not a message has arrived
— an agent waiting on one long tool call is cut at the limit, with the files
it wrote so far kept; `max_turns: 20` stops it after that many model turns
(a reply and its tool calls is one), failing with `stopped after 20 turns
(max_turns: in the flow file)` and what it spent on the record.

A value the rule cannot read is a check error, never a guess: `timeout:
abc`, `retry: 9`, `loop: 0`, `each: columns`, `output: yaml` each fail
`cloudagent check` naming the line. Before this, `timeout: 15m` ran as one
second.

A required agent failing fails the flow, and the remaining groups are skipped. A
project with one agent and no flows is normal — `cloudagent run <agent>` runs it
as a flow of one agent, so there is a single execution path either way.
