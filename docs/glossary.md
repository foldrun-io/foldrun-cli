# Glossary

**A2A** — Agent2Agent, an open protocol for one agent to hand a task to
another run by somebody else. A flow with `a2a: { publish: true }` is served
to outside agents holding an **A2A key**; an agent's `remotes:` are the
outside agents it may call. See [A2A](a2a).

**account** — the top level: people, keys, the library, the wallet, and the
projects under it. Has one owner.

**agent** — one role: a folder with an `agent.md` whose frontmatter grants and
whose prose is the prompt.

**AGENTS.md** — context and defaults, at the account and at each project.
Prose accumulates downward; a frontmatter key replaces whole.

**building blocks** — knowledge, memory, skills, tools, scripts, hooks and
evals: what agents, flows and koder are made from. Each keeps its own small
header (a skill's `name:`, a hook's `on:`); the API and CLI call each one a
`kind` (`/v1/library/<kind>`). koder uses building blocks; an agent's or a
flow's frontmatter is for agents and flows only.

**budget** — a cap: per run (in a flow, or on an agent for its own steps),
per project over a day, week or month, per account the same. Unset is no
limit.

**conclusion** — a step's final reply, as opposed to every turn joined. What
checks and headlines read.

**desk** — an everyday name for a project that does one job on its own —
a blog desk, a Reddit desk — its agents and flows, running on a schedule.
Nothing in the format is called a desk; it is a project.

**deploy** — sending a project's source tree to the platform with
`foldrun deploy`. Never touches runs, state, secrets or memory.

**eval** — a test for an agent or a flow: a task and what a good answer
must contain. Runs on every push.

**flow** — orchestration: a numbered list of steps. Same number, same time.

**gate** — a step that parks the run for a person (`!`, `approve:`, `ask:`).

**group** — the steps that share a number. A step is handed every earlier
group's replies.

**headline** — the first meaningful line of a step's conclusion. The run's
headline is the last step's.

**knowledge** — what people give an agent. Read by all, written by none.

**library** — the account's shared tools, skills, knowledge and memory.
Nearest wins: a project shadows it by defining the same name.

**memory** — what an agent learned, one fact per file. The one place it
writes without a grant.

**preview** — a copy of a project deployed from a branch, evals run,
schedules off, deleted with the branch.

**run** — the record of a flow being driven: every step, event and cost.

**sandbox** — where a step executes: a container or a gVisor pod, made for
the step and destroyed after it.

**share** — a public link to one file in `storage/`, tokened, expiring.

**skill** — a capability an agent loads when a task matches, in the open
Agent Skills format. Inherited unless allowlisted.

**state** — what the next run needs from this one. Travels with a deploy,
never overwritten by one.

**storage** — bytes a person reads or downloads. Regenerated each run.

**model family** — `fable`, `opus`, `sonnet`, `haiku`: a bare family name in
`model:` is that family's latest, so agents do not rot when a new model ships;
`opus-5.5` pins a version. (The old tier words `fast`, `default`, `max` are
no longer model names.)

**tool** — what an agent may call: an API, a script, an MCP server. Granted
by name in `tools:`; absent unless named.

**trigger** — how a flow starts: a person, a schedule, a webhook, an email,
another flow, a file, a URL that changed.

**verify** — a check on a step's outcome: a shell command, or `contains:`,
`matches:`, `file:`, `judge:`. Where arithmetic goes.

**project** — a folder, and the unit of editing, deploying, permission,
budget and backup.
