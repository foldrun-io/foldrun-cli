# FAQ

**Is this a framework?** No. There is nothing to import. An agent is a folder,
a flow is a numbered list in a markdown file, and the CLI or the platform
reads them. You can write a working project in an editor with no
dependency installed.

**Do I need an organization to try it?** No. `curl -fsSL https://cloudagent.ir/install.sh | sh`, a model key,
and `cloudagent init` gives you a project that runs on your machine. The
organization is for running it somewhere that is not your laptop, on a schedule,
with an organization.

**Which models does it use?** Whatever you point it at. `model:` names a
model family — `fable`, `opus`, `sonnet`, `haiku` — and a bare family name is
that family's latest; `opus-5.5` pins a version. Bring your own key for any provider that speaks the Anthropic or the
Chat Completions API — once for the whole organization in Settings → Models
(`cloudagent organization model set`), or per project or agent with a `provider:`
block — and the platform bills you nothing for those tokens. On a hosted
platform every organization brings its own API key — Claude login tokens are not
accepted — or, on CloudAgent's own platform, chooses **CloudAgent's models**:
Anthropic, OpenAI, Gemini, DeepSeek, Moonshot Kimi, Z.ai GLM, Alibaba Qwen, MiniMax or
Xiaomi MiMo on CloudAgent's keys, billed in credits
at CloudAgent's price list. See [Providers](providers).

**Can agents reach the internet?** Yes — the public internet, as themselves,
with the secrets they were granted. Not private networks, not the cloud
metadata endpoint, not the platform's own API or database.

**Can an agent change my website / my CRM / my repository?** Only if its
file names a tool that can, and the reference pattern is to give that tool
only to the agent after a human gate. An agent with no tool that writes cannot
write, whatever it is told.

**What stops a runaway?** Three caps — per run, per project per month, per
organization per month — and the stop button, which destroys the sandbox. An
agent with no `timeout:` runs until it finishes; that is deliberate, and the
caps are the ceiling.

**How do I know what happened while I was asleep?** The run's headline: the
first line of the last agent's reply, which is the runs-list row and the
subject of the notification. Ask your agents to open with a verdict and the
inbox becomes a status board.

**Can two flows write to the same repository?** Yes, and they should not do
it in the same hour. Give each writer its own day, or chain one after the
other with `trigger: flow`.

**I use Claude Code. Does that help?** A subagent at
`.claude/agents/<name>.md` deploys as a CloudAgent agent with no conversion.
The scaffolded `CLAUDE.md` tells your editor the layout.

**Where is my data?** In your project's folder, as files — on your machine,
or on the hosted platform's data volume — and its blobs in the
file store. Nothing is hidden in a database only the platform can read, and
a deploy never touches what an agent learned or a run recorded.

**Can I run it on my own hardware?** The CLI and runtime, yes — that is
what they are for, and they are free. The platform itself is hosted
only. See [Running it yourself](self-hosting).
