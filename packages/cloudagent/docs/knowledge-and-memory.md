# Knowledge, memory and state

Four places hold what an agent knows, and they differ only by who may write.
Getting the four right is most of what separates a desk that improves from
one that repeats itself.

| place | who writes | what belongs there |
|---|---|---|
| **knowledge/** | people | what you tell the agents: reference material, standards, the price list |
| **memory/** | the agent | what it worked out: one fact per file, indexed |
| **state/** | the project | the bookmark between runs: a cursor, an append-only history |
| **storage/** | anyone | bytes a person reads — see [Storage and sharing](storage-and-sharing) |

## Knowledge is given, not learned

`knowledge/` at the project is read by every agent there; `knowledge/`
inside an agent's folder by that agent alone; the organization library's by
every project. Writing to any of them is denied outright — through the
file tools and through a script. An agent that rewrites the price list it was
handed has corrupted its own source of truth; what it discovers goes to
`memory/`.

Knowledge files are **concepts** in the open OKF shape: a
markdown file with frontmatter naming its `type:`, a title, and a
description. The platform maintains `index.md` and `log.md` in each
knowledge and memory directory — an index of what is there and a provenance
log of who changed what — and refuses a push that adds a concept with no
`type:`. Those two files are generated on every write; do not edit them.

```markdown
---
type: Reference
title: Target keywords
description: The queries the business wants to win, and where each is measured.
---
| keyword | location | page |
|---|---|---|
| building inspection geelong | Geelong,Victoria,Australia | /vic/building-inspections-geelong |
```

## Memory is what the agent learned

`memory/` is the one place an agent writes without an explicit `write`
grant. One fact per file, with frontmatter the index can read. An agent that
learns a customer's phone format, a site's quirk, a date that mattered,
writes it there and finds it next run — and a deploy never overwrites memory
a push does not mention, so what was learned survives the next edit to the
prompt.

Memory is per agent by default; the project's `memory/` is shared by the
desk, and the library's by the organization.

## Finding it: search and history

Two tool groups give an agent its own past at scale:

- **`tools: [search]`** — `search_files(query)`: ranked full-text search over
  knowledge, memory, state and storage, at the agent's, the project's and
  the library's scope. Lexical (BM25), not embeddings — nothing leaves the
  box, and the queries an agent makes are rare exact tokens where that
  wins. Behind it is an inverted index built inside the agent's sandbox on the first
  call and refreshed by mtime after that: a file the agent wrote to
  `state/` a moment ago is found on the next search and is the only file
  re-read, and nothing is persisted, so the index can never be stale across
  a deploy or a hand edit. Search first, then read the hit.
- **`tools: [history]`** — `recall_runs()` and `read_run(id)`: what this
  project's earlier runs concluded and what each agent in them said. A reporter
  that wants "what did last week's run find" asks, rather than being handed
  every prior run.

## State is the bookmark

A cursor into a list that takes a fortnight to walk; a dated, append-only
history line per run; last week's positions to diff against this week's.
The next run reads it, a person rarely does. It travels with a deploy and a
deploy never overwrites it. The one habit that keeps it useful: **append,
never rewrite**, so a run that went wrong cannot erase the record of the runs
that went right.

## On the dashboard

Each of these has its own door in a project's sidebar (Skills, Knowledge,
Memory, State), as flows and agents do: a list with a **New** button, and a
page for each one. The page reads the file the way it is meant to be read —
a document rendered, a CSV or a JSON list of records as a table, other JSON
as its keys — and under it the file itself in the same editor a flow has:
line numbers, an **Edit**/**Read** switch for a document and **Save**. Its
saved versions are under the page's **•••** → **Versions**: each one, how it
differs from the file now, and **Restore this version**. A viewer sees the editor read-only. The
State list shows each file's type, size and when it changed; an empty list
offers its **New** button in place. The top bar's **Create new** offers
all of them. **Files** is the whole project as a tree, for anyone who wants
the folders. From a terminal: `cloudagent source new state <name> --template
csv --to <project>` (or `knowledge`, `memory`, `skills`).

## The rule to write by

A value **regenerated** every run — a fetched list, a report — is `storage/`.
A value **accumulated** across runs — dead ends, a history, a cursor — is
`state/`. What the agent *learned* — a fact about the world — is `memory/`.
What you *told* it is `knowledge/`.
