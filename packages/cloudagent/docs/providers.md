# Providers, by name

<span id="your-accounts-own-model-key"></span>

## Your organization's own model key

**Off unless a platform admin turns it on** (22 Nov 2026). Bringing your own
key — this section and every `provider:` block — is one switch for the whole
platform, the setting `models.byok` (`FOLDRUN_BYOK=1`). On CloudAgent's hosted
platform it is off: every model call goes through
[CloudAgent's models](#foldruns-models), metered and billed in credits. Where
it is off, Settings → Models shows no key form, `cloudagent organization model set`
and `use own` are refused (`403`), a key stored earlier is never read (remove
it with `cloudagent organization model remove`), and a deploy, a save or an organization
AGENTS.md that names a `provider:` is refused with
[`config/own-model-key`](checks.md#config-own-model-key). A self-hosted
install with it off runs on the install's own credential
([self-hosting](self-hosting.md)). What follows is how own keys work where a
platform admin turned them on.

The simplest way to bring a key: **Settings → Models**, or
`cloudagent organization model set <provider> --key <api key>`, or
`PUT /v1/organization/model`. Pick a name from the table below (or `custom`
with a base URL and a format), paste an **API key**, and every agent in
every project runs on it. No `provider:` block is needed; one written in
an agent, a project or the organization's AGENTS.md still wins over it.

The key is stored in the organization's vault, encrypted under the organization's own
key, as `FOLDRUN_MODEL_PROVIDER`, `FOLDRUN_MODEL_API_KEY` and, for a custom
endpoint, `FOLDRUN_MODEL_BASE_URL` and `FOLDRUN_MODEL_FORMAT`. The dashboard
and the API show only its last four characters.

**On a hosted platform every organization brings its own key — or chooses
[CloudAgent's models](#foldruns-models).** The platform's own model credential
is for the operator's organizations (`FOLDRUN_PLATFORM_KEY_ACCOUNTS`); an agent in
any other organization with neither is refused before it starts — "no model key: …" on the run — and
an eval's judge or "draft with AI" says the same. Until it has one, every
dashboard page says so in a banner, and **Add your model key** comes first
in [getting started](getting-started.md#the-checklist-on-the-dashboard).
A `provider:` block in the organization's AGENTS.md counts as its key. A **Claude login token**
(`sk-ant-oat…`, from `claude setup-token`) is refused as a customer's key:
Anthropic's terms do not let a third-party product run its customers on
claude.ai logins. Use an API key from the provider.

Tokens on your own key are billed by your provider, not by the platform
([budgets and billing](budgets-and-billing.md)).

## CloudAgent's models

For hosted models, open **Settings → Models** or run
`cloudagent organization model prices`. Check the exact ID, aliases and price in
USD per million tokens before choosing. A family follows its current default.
A pinned version stays fixed. If it retires, choose another enabled version.

A new Claude model opens by itself for direct Claude calls paid by a
subscription, usually within a day of Anthropic listing it. Until it has its
own price it costs the same as the newest priced model of its family, and is
marked as such in the list; that price may change. There, a bare family name
such as `opus` runs the new model. Cloud runs, agents and calls paid from
top-ups keep the newest model with its own price, and naming the new one
there is refused with `model_unavailable` when no route can serve it.

Every call is paid from the organization's credits, wherever it runs: direct
calls, cloud runs, agents, flows, eval judges, the dashboard assistant and
cloudagent. The key and the organization must allow the spending.
A subscription's credits pay first, for every model. Claude then costs
Anthropic's list price divided by your plan's number, and everything else its
standard price times your plan's rate. Top-ups pay the standard price when a
plan limit is reached. Only top-ups pay for fast mode, batches, a Claude model
named as a Bedrock model, and calls made for an end customer.
See [usage and billing](budgets-and-billing.md#foldruns-models).

Calls paid from top-ups use Anthropic's API or Amazon Bedrock, in the order the
operator set.Claude paid from plan credits uses the login pool. An organization with **Anthropic via gateway**
tries the login pool first for Claude paid from top-ups. If the pool is busy or
exhausted before output, the next route serves the same call at the same price.
A busy subscription waits. It never starts a wallet charge.
Bedrock requests originate in Ohio. US profiles can process requests in other
US regions and global profiles can process them outside the US.

Claude uses native Messages. Other models on Bedrock use Converse. Z.ai's GLM
models go to Z.ai itself, at the standard price. Check the
catalogue for model-specific features before relying on tools, thinking or
prompt caching. The gateway uses five-minute cache marks. Input, output,
cache reads and writes have separate rates. Longer prompts can have their
own rates. Insufficient credit returns `402`. For a temporary `503`, respect
`Retry-After` when present. Never replay a partially delivered answer.

- **Choose it:** Settings → Models → *CloudAgent's models*, pick the
  provider, *Use*. Or `cloudagent organization model use foldrun --provider bedrock`,
  or `PUT /v1/organization/model` with `{ "source": "foldrun", "supply": "bedrock" }`.
  An admin chooses, as for the key. `cloudagent organization model use own` (or the
  same page) goes back: a key you stored is kept while you are on
  CloudAgent's models, so switching back is one command.
  `--if-version <n>` (the `choiceVersion` that `cloudagent organization model --json`
  shows; `ifVersion` on the PUT) makes either refused (409) when someone
  chose since you read it, as the Settings page does.
- **The order** an agent's model is found in is unchanged but for one rung: a
  `provider:` block in the agent, the project or the organization's AGENTS.md
  first; then CloudAgent's models, when chosen; then the organization's own key.
- **Which model a family runs** there is the platform's map for that
  provider (`haiku` its smallest, `sonnet` its middle, `opus` and `fable` its
  largest), shown on the page and by `cloudagent organization model prices`. On
  Anthropic each family is the usual Claude model. A model id written out in full runs only if the price list names
  it; anything not listed is refused before the call is made.
- **Your `effort:` on each provider.** The agent runtime speaks Claude's
  API; each provider is sent what its own API documents, the rest left
  out. Anthropic gets the request as written. DeepSeek takes every level
  (`medium` and `xhigh` run as `high`). Kimi takes `low`, `high` and
  `max`: `medium` and `xhigh` run as `high`, and it always thinks. OpenAI's
  GPT-6 models (over its Responses API) take all five; Gemini takes `low`,
  `medium`, `high`, so `xhigh` and `max` run as `high`. MiniMax takes all
  five. Qwen 3.8 runs `max` and `high` as `xhigh` (Alibaba's own mapping).
  Z.ai's GLM-5.3 and 5.4 run `medium` as `high` and `xhigh` as `max`, and
  always think: thinking turned off runs as `low`. GLM-5.2 runs `low` and
  `medium` as `high`. Older GLM models have no effort setting, and neither
  has MiMo, so none is sent. Where a level is changed the agent's log
  says so. No provider is sent `temperature` or
  `top_p` — the reasoning models fix them.
- **What GLM does differently** (measured 1 January 2027). A forced tool
  (`tool_choice` `any` or `tool`) and a JSON schema are asked for in words, so
  check the answer. `glm-5.4` and `glm-5.3-flash` read images; `glm-5.3` does
  not. On `glm-5.3` and `glm-5.3-flash` a stop sequence can also match inside
  the hidden thinking and end the call with no text, and every stop is
  reported as `end_turn`.
- **Where each provider processes the prompt** is its own: DeepSeek in
  the People's Republic of China (its privacy policy), Moonshot in
  Singapore, Alibaba's Qwen in its Singapore region, the others as their own
  terms say. Choose the provider
  your data may go to.
- **What is refused**, before anything is sent: a model not on the price
  list; the provider's own paid tools (web search, code execution run by
  the provider), priority service tiers, audio, more than one completion per
  call; a document fetched by URL. An image by URL is held at a fixed
  token count. What is allowed is listed per provider; nothing else passes.
- **No daily limit.** Today's spend is shown on the page. Calls stop when the
  credit balance reaches zero.
- **Never a silent fallback.** If CloudAgent's models are switched off,
  withdrawn for your organization, or the chosen provider is not available, every
  agent is refused with the reason — it never runs on your stored key, or on
  anything else, instead.
- **Where it is metered:** every call on CloudAgent's keys goes through the
  platform's model gateway, whoever makes it — the agent, a `curl` from its
  sandbox, an eval's judge or grader, *draft with AI*, the dashboard
  assistant. The key never enters the sandbox. The run page shows
  *CloudAgent models · OpenAI* as the agent's credential.

Not on self-hosted installs: there the organization brings its own key.

What `provider: { name: … }` resolves to: the table below is what the
runtime believes.

**Three formats.** `anthropic` endpoints are spoken to directly. `openai`
endpoints (Chat Completions) and `responses` endpoints (OpenAI's newer
Responses API) are reached through the runtime's own translator, a loopback
server inside the run sandbox that lives as long as one agent's work — the same server,
a second pair of mappings. An eval's `judge:` and "draft with AI" go through
the same translator, started for that one call, so they work on any key a
run works on. The dashboard's assistant does not: it needs an
`anthropic`-format provider or the platform's models. No preset defaults to `responses`; a block asks
for it by name (`name: openai` + `format: responses`). **Verified**
means a tool loop was actually driven through the endpoint from this
runtime. A name without it is **documented, not proven**: the address, wire
format and header shape were read from the provider's own documentation and
nobody here has watched an agent complete a run against it. Run
`cloudagent probe <model>` before a flow depends on one.

Today that is **3 of 29**: only `anthropic`, `openrouter` and `openai` have
ever run an agent from this runtime. Those counts and every `verified` mark
in the table are checked against the code by `tests/providers.test.ts` — the
figure above went stale once already, which is exactly the kind of claim
that should not be maintained by hand.

`params:` on the provider block reaches only `openai`- and `responses`-format
endpoints, where the translator builds the request. An `anthropic`-shaped endpoint is spoken to
directly by the SDK, so its knobs are set at the provider (an OpenRouter
preset, say); the file warns if you try.

| name | provider | format | base URL | key header | verified | note |
|---|---|---|---|---|---|---|
| `anthropic` | Anthropic | anthropic | `https://api.anthropic.com` | x-api-key | yes | Models newer than Opus 4.6 reject `top_k` with a 400; the runtime never sends it unless a `params:` block does. |
| `openrouter` | OpenRouter | anthropic | `https://openrouter.ai/api` | bearer | yes | Hundreds of models behind one key. Its own docs disagree on how well non-Anthropic models hold a tool loop on this endpoint — probe the model you mean to use. |
| `deepseek` | DeepSeek | anthropic | `https://api.deepseek.com/anthropic` | x-api-key |  | Ignores top_k, cache_control and thinking budgets; Claude model names are remapped to DeepSeek's. |
| `kimi` | Moonshot Kimi | anthropic | `https://api.moonshot.ai/anthropic` | bearer |  | Own model ids only. Known bug (2026-09): K3 reuses one `tool_use` id across separate calls, which breaks a tool loop. |
| `moonshot` | Moonshot Kimi | anthropic | `https://api.moonshot.ai/anthropic` | bearer |  | Same endpoint as `kimi`. |
| `zai` | z.ai (GLM) | anthropic | `https://api.z.ai/api/anthropic` | bearer |  |  |
| `minimax` | MiniMax | anthropic | `https://api.minimax.io/anthropic` | bearer |  |  |
| `qwen` | Alibaba Qwen (Model Studio) | anthropic | `(per plan — set base_url)` | x-api-key |  | base_url depends on the plan: pay-as-you-go `https://<alibaba-workspace-id>.<region>.maas.aliyuncs.com/apps/anthropic`; Coding Plan `https://coding-intl.dashscope.aliyuncs.com/apps/anthropic`. Own model ids, no remap; no `reasoning_effort`, use thinking. |
| `fireworks` | Fireworks AI | anthropic | `https://api.fireworks.ai/inference` | bearer |  | No server-side tools; no adaptive thinking. |
| `deepinfra` | DeepInfra | anthropic | `https://api.deepinfra.com/anthropic` | bearer |  |  |
| `sambanova` | SambaNova | anthropic | `https://api.sambanova.ai` | x-api-key |  | No server-side tools, base64 images only. |
| `vercel` | Vercel AI Gateway | anthropic | `https://ai-gateway.vercel.sh` | bearer |  | Model ids are namespaced, e.g. openai/gpt-5. |
| `litellm` | LiteLLM (yours) | anthropic | `(set base_url for your organization)` | x-api-key |  | base_url is your proxy, e.g. http://litellm.internal:4000. It presents an Anthropic endpoint and speaks anything behind it. |
| `cloudflare-gateway` | Cloudflare AI Gateway | anthropic | `(set base_url for your organization)` | x-api-key |  | base_url is https://gateway.ai.cloudflare.com/v1/<account-id>/<gateway>/anthropic — a pass-through to Anthropic with logging; for Cloudflare's own models use name: cloudflare. |
| `ollama` | Ollama (local) | anthropic | `http://localhost:11434` | x-api-key |  | v0.14+ (2026-01). Ignores `tool_choice` and `cache_control`; accepts but does not enforce thinking budgets; base64 images only. Any key value is accepted. |
| `lmstudio` | LM Studio (local) | anthropic | `http://localhost:1234` | x-api-key |  |  |
| `vllm` | vLLM (yours) | anthropic | `(set base_url for your organization)` | bearer |  | base_url is your server (default :8000). Start it with `--enable-auto-tool-choice` and a `--tool-call-parser` or no tool loop closes. |
| `openai` | OpenAI | responses | `https://api.openai.com/v1` | bearer | yes | The Responses API by default since 3 Nov 2026: GPT-6 Astra and GPT-6.1 Sol call tools there alone, and GPT-6 Luna on Chat Completions only with reasoning off. PDFs cross as input files and `reasoning.effort` is native; every turn still carries the whole conversation (`store: false`). `format: openai` says Chat Completions, for an older model or a proxy that speaks only that. |
| `gemini` | Google Gemini | openai | `https://generativelanguage.googleapis.com/v1beta/openai` | bearer |  | Google's OpenAI-compatible route. Unknown parameters are ignored silently; reasoning cannot be switched off on the newest models. |
| `xai` | xAI Grok | openai | `https://api.x.ai/v1` | bearer |  | Sends `max_completion_tokens` and `reasoning_effort`. |
| `groq` | Groq | openai | `https://api.groq.com/openai/v1` | bearer |  | Sends `max_completion_tokens` and `reasoning_effort`. |
| `mistral` | Mistral | openai | `https://api.mistral.ai/v1` | bearer |  |  |
| `together` | Together AI | openai | `https://api.together.ai/v1` | bearer |  |  |
| `cerebras` | Cerebras | openai | `https://api.cerebras.ai/v1` | bearer |  | Sends `max_completion_tokens` and `reasoning_effort`. |
| `huggingface` | Hugging Face | openai | `https://router.huggingface.co/v1` | bearer |  | The Inference Providers router; model ids are Hub ids, e.g. meta-llama/Llama-3.3-70B-Instruct. |
| `cloudflare` | Cloudflare Workers AI | openai | `(set base_url for your organization)` | bearer |  | base_url is https://api.cloudflare.com/client/v4/accounts/<account-id>/ai/v1 |
| `nebius` | Nebius Token Factory | openai | `https://api.tokenfactory.nebius.com/v1` | bearer |  |  |
| `novita` | Novita | openai | `https://api.novita.ai/openai` | bearer |  | Also has an Anthropic-shaped route at `https://api.novita.ai/anthropic` — spell it out with `format: anthropic` to skip the translator (header shape unverified). |
| `hyperbolic` | Hyperbolic | openai | `https://api.hyperbolic.xyz/v1` | bearer |  |  |

**Not on the list, and why.** Vertex AI puts the model in the URL, so a base
URL alone cannot reach it; Bedrock's legacy InvokeModel streams AWS events, not
SSE — both are enterprise arrangements with their own gateways. xAI documents
no Anthropic-shaped route (an earlier note that it was deprecated traced only
to an unofficial mirror), so xAI is reached as `openai`. GitHub Models retired
on 2026-07-30. OpenAI's Assistants API sunset on 2026-08-26 and was never
targeted. Perplexity was removed on 2026-09-06: its Sonar chat route sunsets
on 2026-09-27 ("Sonar will be supported until September 27, 2026") and the
successor Agent API is not Chat-Completions-shaped, so there is nothing to
spell out for it.

**Chat Completions vs Responses.** Every non-OpenAI vendor in the `openai`
rows speaks Chat Completions and none has retired it — OpenAI says it will
support Chat Completions indefinitely; what it retires is the Assistants API
(26 August 2026). Chat Completions stays the translation that reaches
everyone. `format: responses` (added 2026-09-07) speaks the Responses API for
the endpoints that have it — OpenAI, and xAI, Groq, Nebius, Cloudflare in
various states of beta. What it carries that Chat Completions cannot: a
`document` block crosses as an `input_file`, so a PDF an agent reads reaches
the model instead of being dropped; `reasoning.effort` is the native knob;
`store: false` is sent so nothing is kept on the provider's side. What it
does not do: OpenAI's server-side tools (web search, file search, code
interpreter) are still dropped — tools run on the box for every model —
and `previous_response_id` is not used, so every turn carries the whole
conversation, as it does everywhere else. Mapped against the shapes in
OpenAI's own SDK (`openai@6`, `resources/responses`) and driven live on
2026-09-07 through OpenRouter's Responses route (`base_url:
https://openrouter.ai/api/v1`, `format: responses`): `cloudagent probe
openai/gpt-4o-mini` closed a streamed tool loop — tool call made, result
read back, three requests, $0.0057. Then against OpenAI's own endpoint
(`name: openai`, `format: responses`, no `base_url`) the same day:
`gpt-4o-mini` closed the loop for $0.0059 and `gpt-5-mini` for $0.0311. The
origin found two things the gateway had hidden: `safety_identifier` is
capped at 64 characters, so a long organization id is now sent hashed; and a
model that does not reason (`gpt-4*`, `gpt-3*`, `chatgpt-*`, `gpt-5-chat-*`)
refuses `reasoning.effort` outright — the translator leaves the knob off for
those families on both wires and says so in the drop line. Every other id
keeps it, because a gateway ignores a field it cannot use and an o-series,
gpt-5, grok or deepseek-r model wants it.

### Images and PDFs an agent reads

An agent that reads an image or a PDF with its Read tool — a run's
[inputs](runs#inputs), a screenshot it took — gets it back as an image or a
document block. On an Anthropic endpoint the model sees it as it is. Through
the translator:

| | Chat Completions (`format: openai`) | Responses (`format: responses`) |
|---|---|---|
| an image a tool returned | sent in a user message right after the tool results, labelled with the call it came from (a tool message carries text alone) | carried in the tool output |
| a PDF a tool returned | not sent — no portable Chat part takes one | carried as an `input_file` |
| an image or PDF in the message itself | images sent; PDFs not | both sent |

Wherever a file is not sent, the model is told so in its place — "a PDF was
here, but this model endpoint cannot be shown PDFs" — so it never answers as
though it had seen it, and the run trace says what was left out. To give a
model on Chat Completions a PDF's text, read it with a script. Whether a given
model can see images at all is the provider's; one that cannot refuses or
ignores the image.

Audio and video are never sent as sound or video: no endpoint above is sent
one, whatever its provider supports. They reach a model as text instead —
CloudAgent transcribes the speech and reads a video's on-screen text on its own
servers, with the `text` tool (`tools: [text]`) or as a `<file>.txt` beside
the file ([Files to text](extract.md)), and the model is sent that text.

### Persian prompts, by model (checked 11 Nov 2026)

An eval of eight Persian tasks, compared on Haiku, Sonnet and Opus with **Compare
models** ([Evals](evals#comparing-models)). Each case pairs a deterministic
check, where one fits, with a judge on `opus` (low effort). The subject
was a plain agent told to write natural Persian, keep code in Latin script
and use Persian digits:

| case | fast (Haiku) | default (Sonnet) | max (Opus) |
|---|---|---|---|
| half-spaces in a short paragraph | pass | pass | pass |
| a formal notice to a customer | fail | pass | pass |
| Persian digits and thousands separators | pass | pass | pass |
| a command kept intact in Persian text | pass | pass | pass |
| a one-sentence summary | pass | pass | pass |
| a technical translation from English | pass | pass | pass |
| exactly three numbered points | pass | fail | pass |
| Persian when asked in English | fail | pass | pass |
| **passed** | **6 / 8** | **7 / 8** | **8 / 8** |
| cost per run · time | $0.013 · 6.7 s | $0.015 · 6.5 s | $0.024 · 8.4 s |

Every tier wrote correct Persian: half-spaces where they belong, Persian
digits when asked, code and commands left intact inside right-to-left text.
The three failures were following the task, not the language:

- `haiku` opened the formal notice with a line about itself and invented a
  Persian calendar date the task never gave;
- `haiku` made one grammatical slip («سامانه نام دامنه … رکوردهایی هستند»);
- `sonnet` added an introductory line and ran one list item past its
  ten-word limit.

The whole comparison cost $0.42 (runs and judges together).

**The prompt fixed them, not the tier.** The same agent was then told, in
its prose, the four things it had got wrong: the reply is the deliverable
(no line about itself, no closing offer); never invent a date, name or
number; count before answering when the task sets a limit; check that
subject and verb agree. Run again with `repeat: 2`, `haiku` passed 16 / 16
and `opus` 16 / 16, at $0.010 and $0.020 a run ($0.49 for the comparison).

A flow around the first agent instead — a `verify: judge:` that the reply
holds no extra line and meets its limits, with `retry: 2` — did worse:
`haiku` 14 / 16 and `sonnet` 16 / 16, three times slower (about 34 s a
run). Both of `haiku`'s misses were one technical translation that opened
with a stray English "The", which the verify claim did not ask about. A
judge checks what its claim names, so name the failure you have seen.

So for Persian: write the rules your eval catches into the agent's prose
first, and keep `haiku` if it passes them. A strict shape (a fixed format,
an exact length) is checked best by a deterministic `verify:` on the
artefact. Two runs per case is still a small sample: run the comparison on
your own agent's cases with `repeat: 3` before moving an agent in a flow to `haiku`.

## Why a turn stopped

Every model reply ends with a stop reason, and the model loop acts on it: run
the tool, carry on, or stop. An Anthropic-shaped endpoint sends its own. For a
translated one the translator reads what the provider said and gives the
closest Anthropic word, because the loop only understands those:

| stop reason | Chat Completions (`format: openai`) | Responses (`format: responses`) |
|---|---|---|
| `end_turn` | `stop`, or anything unrecognised | a completed response |
| `max_tokens` | `length` | `incomplete_details.reason: max_output_tokens` |
| `tool_use` | `tool_calls`, `function_call`, or any reply carrying a tool call | any reply carrying a function call |
| `stop_sequence` | `stop` plus the matched string — vLLM's `stop_reason`, SGLang's `matched_stop` — when it is one of the request's `stop_sequences` | never: the Responses API has no stop sequences, and they are dropped |
| `refusal` | `content_filter` (OpenAI, Azure, Gemini's safety block) | a `refusal` content part, or `incomplete_details.reason: content_filter` |
| `model_context_window_exceeded` | Mistral's `model_length` | never: a full context is a 400 there, and the error crosses as one |
| `pause_turn` | never | never — it belongs to Anthropic's server-side tools, which the translator drops |

A cut-off reply beats a tool call: a `length` finish with half a tool call
in it reads as `max_tokens`, so the loop does not run a truncated call. A
refusal beats everything. Plain OpenAI says `stop` whether the model finished
or hit a stop sequence, so on OpenAI itself a stop sequence reads as
`end_turn`.

`cloudagent probe` prints the stop reason the model ended on. A healthy probe
says `end_turn`; `max_tokens`, `refusal` or `model_context_window_exceeded`
there names the failure a run would hit the same way.
## Verified 2026-09-02

The translator itself was driven end to end from `cloudagent probe` against
OpenRouter's Chat-Completions route (`format: openai`,
`base_url: https://openrouter.ai/api/v1`) — the one OpenAI-shaped endpoint we
hold a key for. A tool loop closed, streamed, on:

| model | tool call | result read back | cost |
|---|---|---|---|
| `openai/gpt-4o-mini` | yes | yes | $0.0058 |
| `meta-llama/llama-3.3-70b-instruct` | yes | yes | $0.0073 |

`google/gemini-2.5-flash` was refused with a 402 by OpenRouter — the key's
weekly limit could not reserve the 32,000 `max_tokens` the model loop asks
for — and that refusal arrived as a well-formed Anthropic error with the
provider's own words, which is the pass-through working. Gemini's own
endpoint (`name: gemini`) awaits a Google key.

## Is the key still good?

A key can be revoked, expire, run out of credit or have its endpoint moved,
and the platform used to find that out the way you would: a desk failing at
five in the morning.

Once a day, every provider block this organization's files actually use — the
organization's, each project's, each agent's — is asked one minimal question:
a single request, one token of output, at the endpoint a run would use, with
the key a run would send. It costs a fraction of a cent, and a year of it
costs less than one ordinary run. Blocks sharing an endpoint and a key are
checked once, because they are one credential.

This is not `cloudagent probe`. That asks whether a model can drive an agent,
which is a question about a model and is asked once. This asks whether an
endpoint still takes your key, which is a question about a credential and
has to be asked over and over — so it has to be cheap.

| verdict | what it means |
|---|---|
| ok | the key was accepted and the model answered |
| busy | rate limited, which means the key is fine — never reported as a fault |
| credential | 401, 402 or 403: revoked, rotated, wrong for this endpoint, or out of credit |
| not-found | the endpoint or the model id does not exist there — check `base_url` and `models:` |
| unreachable | no answer, or a `base_url` that is not a URL |
| provider-error | failing at their end |

Only a newly broken provider is reported. A key that was dead yesterday and
is dead today is not news, and an alert that arrives every morning is an
alert people filter. `GET /v1/organization/providers` shows the last check and
what would be checked; `POST` forces one, for the minute after rotating a
key. From the terminal, `cloudagent organization providers` prints the same table
(✓, ✗ with the verdict, or · for never checked) and `--check` forces one;
a dead key is a non-zero exit, so a deploy script can refuse to continue.
In the dashboard, Settings → Secrets & connections → Provider check shows the same check per
provider, with **Check now** (editor and above, since it spends a request).

## When a provider says no, the run says why

A refused model call used to leave two facts in the record and neither was
the reason:

```
egress: POST api.anthropic.com/v1/messages → 401 × 4 [FOLDRUN_MODEL_KEY]
API Error: 402 This request would exceed your available credits
```

That is a status code and a sentence written by an SDK. The actual cause —
the subscription's five-hour window part used, with overage switched off for
lack of credits, a state that clears by itself at a known minute — was in
the response headers all along, and nothing read them.

Now it does. On a refusal (401, 402, 403, 429) CloudAgent keeps the
`anthropic-ratelimit-unified-*` headers and `retry-after` from that one
response, and writes one line into the agent's trace and onto its
failure line — the line the run record shows, the desks' headlines quote and
`cloudagent report` reads:

```
the subscription refused this burst — the 5-hour window is 35% used but
overage is off (out of credits); it resets at 14:00 Sydney — no second
supply is configured
```

Reset times are told in the agent's own timezone, resolved by the usual
cascade (agent → flow → project → organization → `FOLDRUN_TIMEZONE` → UTC), so
a run scheduled in Sydney is not told when its quota returns in UTC.

Three things the line is careful about:

**A spent window is not a dead key.** A refusal that carries rate-limit
headers is the supply — wait, or add credits. A 401 or 403 carrying *no*
rate-limit headers at all is the credential itself, and says so:

```
the credential was refused (HTTP 401) and the response carried no
rate-limit headers, so this is the key itself — invalid, revoked, or wrong
for this endpoint — not a spent window
```

The two used to read identically, which is how an hour goes into proving a
valid key was valid.

**A wait is a number.** A 429 that named `retry-after` says how long — `and
asked us to wait 30s` — and one that named nothing says that instead of
implying a wait nobody promised.

**Where the agent can go next is part of the sentence.** Every refusal line
ends with one of three states: `trying the second supply`, `the second
supply refused it too`, or `no second supply is configured`. The last is a
deliberate arrangement, not a gap — a project with one provider and no
fallback is a normal thing to run — and it is said out loud so an agent never
ends in silence over it.

Nothing else from the response's headers is kept. The list is an allow-list
of the rate-limit headers above, not a prefix match, and no request header —
so no credential — is read at all.
