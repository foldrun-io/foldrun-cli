# The four jobs

Running agents is four jobs, and every setting that controls them does one:

| Job | What it decides |
|---|---|
| **Governance** | who answers for it, and what it may spend, decide and ship |
| **Guardrail** | what it may reach and call, and what stops it mid-run |
| **Observability** | what is recorded, and who is told |
| **Evaluation** | how its work is judged |

These are the same settings CloudAgent has always had. You can write each one at
the top of the file, as before, or group them under the job they do:

```yaml
---
name: blog-desk
governance:
  owner: ops@acme.io
  budget: 60/month
  deploy_block: secrets
guardrail:
  limits: {calls: 300, repeat: 5}
  network: trusted
observability:
  notify: {email: ops@acme.io, events: [failed]}
  alerts: {failure_rate: 30%, new_host: true}
evaluation:
  judge: {model: haiku}
---
```

reads exactly as `owner:`, `budget:`, `limits:` and the rest written at the
top. Either way works, and the two can be mixed in one file.

## Which field belongs to which job

| File | `governance:` | `guardrail:` | `observability:` | `evaluation:` |
|---|---|---|---|---|
| `AGENTS.md` | `owner`, `budget`, `priority`, `concurrency`, `compute`, `deploy_block` | `limits`, `network`, `network_enforce`, `hooks` | `alerts`, `telemetry`, `notify`, `capture` | `judge` |
| an agent | `owner`, `budget` | `limits`, `network`, `hooks`, `disallowedTools`, `permissionMode`, `secrets`, `sandbox`, `compute` | — | — |
| a flow | `owner`, `approvers`, `approve_within`, `budget`, `priority` | `throttle`, `debounce`, `overlap`, `disable_after`, `live` | `issues`, `sla` | — |

A field that does none of the four, such as `name`, `model`, `tools`,
`trigger` or `schedule`, is written at the top. The rules on a flow line,
such as `verify:` and `limits:` under an agent, stay where they are.

## The rules

- **One place, not both.** A field written at the top *and* inside its block
  is refused: `cloudagent check` and a deploy stop on
  [`config/conflict`](checks#config-conflict) until one is removed.
- **The right block.** A setting inside another job's block is not read —
  a guardrail under `governance:` would guard nothing — so check refuses it
  and says which block it belongs in
  ([`config/misplaced`](checks#config-misplaced)).
- **Editing keeps the form.** Settings, the CLI and the flow canvas edit a
  field where it is written, inside its block or at the top, and add a new
  one at the top. A block written on one line (`guardrail: {network: [a.com]}`)
  is not rewritten for you: the edit is refused (`409`) and asks for the block
  one key per line.
- **Only the three settings files.** Blocks are read in an agent's
  `agent.md`, a flow and `AGENTS.md`. In knowledge, memory, skills and every
  other document, `governance:` and the rest are that document's own words
  and are left as written.
- **The cascade is unchanged.** The organization's `AGENTS.md`, then the
  project's, then the agent, then its flow line: a block at one level and a flat
  key at another combine exactly as two flat keys would.

## `judge:` — the evaluation default

`judge: {model, effort}` in `AGENTS.md` is the model, and how hard it
thinks, for every grader in the project: each eval's `judge:` checks and
every `verify: judge:` on a flow line. An eval that names its own `model:` keeps
it. Unset, judges run on the fast tier. Field by field, the project's wins:
a project that sets only `effort` keeps the organization's `model`.

## Where each job shows

| Job | In the dashboard | In the CLI |
|---|---|---|
| Governance | Settings → Defaults & policies → Governance: owner, budget, deploy rules, pause, organization, API | `cloudagent jobs`, `cloudagent organization set governance.<field>` |
| Guardrail | Settings → Defaults & policies → Guardrail: network enforcement; each agent's page | `cloudagent check --security`, `cloudagent agent network` |
| Observability | Settings → Defaults & policies → Observability: notify, alerts, telemetry; Observe, Issues | `cloudagent issues`, `cloudagent organization telemetry` |
| Evaluation | Settings → Defaults & policies → Evaluation: the judge; the Evals page | `cloudagent eval --to <project>` |

`cloudagent jobs` prints all four; with `--to <project>`, each field's value
there, the organization's, and how the two combine. They do not all simply
override: `network_enforce` is on when either turns it on, a project's
`budget` and the organization's both apply, `hooks` run from both, `network`
takes its level from the nearest setting and its sites from every level, `limits` merge key by key, `judge`
field by field, and `priority` and `concurrency` are read from the organization
alone. The rest — `owner`, `notify`, `alerts`, `telemetry` and others — the
project's replaces the organization's whole. Fields the CLI cannot set (`limits`,
`network`, `hooks`, `capture`, …) are written in `AGENTS.md`.
