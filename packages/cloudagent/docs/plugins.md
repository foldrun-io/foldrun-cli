# Plugins

A plugin is one package that holds skills, MCP servers and hooks that belong
together: a team's GitHub plugin may bring a skill that says how to review a
pull request, the connection to GitHub, and a hook that refuses a force push.
CloudAgent reads the open [Agent Plugins](https://agent-plugins.org) format
(1.0 and 1.1), the one several coding agents share, and the skills, commands
and MCP servers of a plugin made for Claude Code.

## What each part becomes

A plugin has no life of its own here. Each part becomes the kind of file you
would have written yourself, in the project or in the organization library:

| In the plugin | Here | An agent gets it when |
|---|---|---|
| `skills/<name>/SKILL.md` | a skill, `skills/<name>/` | its `skills:` names it, or it has no `skills:` |
| `commands/<name>.md` (Claude Code) | a skill, `skills/<name>/` | the same |
| a server in `mcp.json` (`.mcp.json` for Claude Code) | a tool, `tools/<name>/` | its `tools:` names it |
| `hooks.json` | one hook, `hooks/<plugin>/` | its `hooks:` names it, or an `AGENTS.md` does for everyone |

A `.` in the plugin's name becomes `-`: `acme.guard` is the hook `acme-guard`.

A plugin keeps what it needs between runs in the project's
`state/plugins/<plugin>/`, as any other state: a deploy never touches it.

## Importing one

From the dashboard (**Plugins**, on the Skills, Tools and Hooks pages of a project or of
the Library), from a terminal, or with the [API](api):

```sh
cloudagent import ./github-plugin          # a folder holding plugin.json
cloudagent import github-plugin.zip
cloudagent import github-plugin.zip --library
```

1. **Reviewed.** Every file goes through the [skill safety
   rules](checks#skill-safety-rules). A blocking finding stops the import.
   What a hook runs, where a server sends what an agent gives it, and which
   secrets it asks for are shown in plain words and need your OK.
2. **Shown.** What would be added, and everything that would be left out,
   with why. Nothing is written yet.
3. **Written on your confirm**, in one revision (History undoes it). If the
   plugin or the project changed in between, the import is refused and you
   look again.

A name that is already taken, by your own skill, tool or hook or by another
plugin, is refused: a plugin never replaces what it did not bring.

Passwords never come in a plugin. Where its settings say `${GITHUB_TOKEN}`,
the tool asks for the secret of that name; set it with
`cloudagent secrets set GITHUB_TOKEN`. A plugin with a key written into it is
refused.

## Updating and removing

```sh
cloudagent import --list                         # what is installed, and what was edited since
cloudagent import github-plugin.zip --overwrite  # replace it with this version
cloudagent import --remove github                # every part of it
```

An update replaces the plugin's own files and deletes the ones the new
version no longer has; the list is shown first. A file you edited here since is
marked: it is replaced when the new version still has it, so copy your change
out first, and kept when it does not. Removing takes every file the plugin brought that nobody changed, keeps
the edited ones, and says which agents still name a part of it.

## How its hooks run

An agent with `hooks: [acme-guard]` runs the handlers in that folder's
`hooks.json`, with the format's own five events:

| Event | When | It can |
|---|---|---|
| `SessionStart` | the agent starts | add context |
| `UserPromptSubmit` | its task is about to be given | add context, or refuse it |
| `PreToolUse` | before a tool runs | allow or refuse it |
| `PostToolUse` | after a tool ran | add context |
| `Stop` | the agent is about to finish | send it back to work, at most three times in a row |

Each handler is a program started on its own in the agent's sandbox, in the
plugin's folder, with `PLUGIN_ROOT` and `PLUGIN_DATA` set. A
`UserPromptSubmit` or `PreToolUse` handler that fails refuses; the others are
noted on the run's trail and the agent goes on. A plugin whose files changed
while the agent was working runs nothing.

Programs run under the agent's own [`network:`](network): a site a server or
a hook needs that is not on the trusted list goes in the agent's list. Your
own [hooks](hooks) keep their events and work beside a plugin's.

## What is not read

Said in the review, part by part: hooks in Claude Code's own format, and a
Claude Code plugin's agents, output styles, themes, monitors and language
servers. Images and other files that are not text do not come beside a
plugin's programs. Packages a program installs for itself may be installed
again on each run.
