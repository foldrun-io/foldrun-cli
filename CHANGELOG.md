# Changelog

Notable changes to the `foldrun` CLI. The format is
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow
[Semantic Versioning 2.0.0](https://semver.org/spec/v2.0.0.html) from 1.0.0:
a patch is a bug fix, nothing new; a minor adds something and breaks
nothing; a major breaks something, and its entry opens with Breaking
changes. Pre-releases (`1.3.0-rc.1`) are published under npm's `next` tag.

Entries are drafted from the commit subjects by `npm run release` and then
edited by a person.

## [Unreleased]

### Changed

- Cloud browsing defaults to Google Chrome stable. `foldrun report <run-id> live`
  and `--follow` show the actual browser, its version and why it switched to
  Chromium when applicable. Local browser defaults are unchanged.

<!-- releases -->

## [91.3.2] — 2027-01-02

### docs

- the bundled copy follows foldrun-docs (inputs: and large stored files) ([d7313f5](https://github.com/foldrun-io/foldrun-cli/commit/d7313f5))

## [91.3.1] — 2027-01-01

### deps

- @foldrun/core 103.2.0 ([1d4e614](https://github.com/foldrun-io/foldrun-cli/commit/1d4e614))

## [91.3.0] — 2027-01-01

- import --remove takes a plugin's name only; a link in a plugin's zip is refused; a project's own folder is no wrapper ([eb77c29](https://github.com/foldrun-io/foldrun-cli/commit/eb77c29))
- CloudAgent's copy of the docs ([832ca70](https://github.com/foldrun-io/foldrun-cli/commit/832ca70))
- import takes a plugin; --list and --remove for the ones there ([c35b83c](https://github.com/foldrun-io/foldrun-cli/commit/c35b83c))

### docs

- synced ([7077f50](https://github.com/foldrun-io/foldrun-cli/commit/7077f50))
- GLM on Z.ai, from foldrun-docs ([c5b0054](https://github.com/foldrun-io/foldrun-cli/commit/c5b0054))

### import

- an edited file kept beside a new spelling is still said to be kept ([752515d](https://github.com/foldrun-io/foldrun-cli/commit/752515d))
- an edited file renamed by case alone is said to be replaced ([baeaf31](https://github.com/foldrun-io/foldrun-cli/commit/baeaf31))
- a project that holds a plugin.json stays a project; an update says which edited files it keeps ([d760853](https://github.com/foldrun-io/foldrun-cli/commit/d760853))
- a plugin's zip is made again from the files it names; a package and claude:/codex: keep their meaning ([9afe611](https://github.com/foldrun-io/foldrun-cli/commit/9afe611))
- a plugin's zip is read by its names, links and .env files are refused; docs synced ([c7a444d](https://github.com/foldrun-io/foldrun-cli/commit/c7a444d))
- say which edited files a plugin's new version replaces ([4c18037](https://github.com/foldrun-io/foldrun-cli/commit/4c18037))

## [91.2.2] — 2027-01-01

### deps

- @foldrun/core 103.1.0 ([846d525](https://github.com/foldrun-io/foldrun-cli/commit/846d525))

## [91.2.1] — 2026-12-31

### docs

- sign-up one step at a time, in the bundled API page ([1b72260](https://github.com/foldrun-io/foldrun-cli/commit/1b72260))

## [91.2.0] — 2026-12-31

### New in the public API

- the `--buyer` flag
- the `--national-id` flag
- the `--economic-code` flag
- the `--postcode` flag
- the `--clear-national-id` flag

### help

- the options of an Iranian invoice ([ec7db5f](https://github.com/foldrun-io/foldrun-cli/commit/ec7db5f))

### tests

- the help snapshot, with the invoice options ([da24a0c](https://github.com/foldrun-io/foldrun-cli/commit/da24a0c))

## [91.1.0] — 2026-12-31

- fix(wallet): the plan's own charge is shown before a Toman payment, and buyer IDs stay with whole-organization members ([f2ed769](https://github.com/foldrun-io/foldrun-cli/commit/f2ed769))
- fix(wallet): a plan paid in Toman never costs more than was shown ([42075a0](https://github.com/foldrun-io/foldrun-cli/commit/42075a0))
- fix(billing): the Toman price is said first; one kind of buyer number at a time ([f2dcc80](https://github.com/foldrun-io/foldrun-cli/commit/f2dcc80))
- feat(billing): top up in Toman, Iranian invoice details, and the balance after each line ([e354ef9](https://github.com/foldrun-io/foldrun-cli/commit/e354ef9))

### billing

- the flag table lists the buyer flags; a test's type ([a758b40](https://github.com/foldrun-io/foldrun-cli/commit/a758b40))

### billing details

- the clear switches never swallow the next word ([4dbd8d0](https://github.com/foldrun-io/foldrun-cli/commit/4dbd8d0))

### docs

- api.md as published ([617f7b3](https://github.com/foldrun-io/foldrun-cli/commit/617f7b3))

## [91.0.0] — 2026-12-31

### Breaking changes

- the CLI now runs on @foldrun/core 103.0.0, a new major. (0a59fd2)

### deps

- @foldrun/core 103.0.0 ([0a59fd2](https://github.com/foldrun-io/foldrun-cli/commit/0a59fd2))

## [90.0.1] — 2026-12-31

### docs

- the self-hosting installer's new address; main is never rewritten by a push ([8513716](https://github.com/foldrun-io/foldrun-cli/commit/8513716))

## [90.0.0] — 2026-12-31

### Breaking changes

- Node.js 26 or newer is needed; an installed copy on an older Node keeps running and says how to get it. (e721a93)
- the Node.js it runs on (>=26) — was >=22

- fix(install): install.sh stops on an older Node instead of replacing a working copy ([5e33490](https://github.com/foldrun-io/foldrun-cli/commit/5e33490))

### docs

- the bundled pages say Node.js 26 ([3d9e92a](https://github.com/foldrun-io/foldrun-cli/commit/3d9e92a))

### feat

- Node.js 26, and a copy on an older Node is told the one command that puts it right ([e721a93](https://github.com/foldrun-io/foldrun-cli/commit/e721a93))

### fix

- a refused update names the Node.js range the release asks for ([3ebefc1](https://github.com/foldrun-io/foldrun-cli/commit/3ebefc1))

## [89.3.1] — 2026-12-30

### deps

- @foldrun/core 102.2.1 ([dfb0e5b](https://github.com/foldrun-io/foldrun-cli/commit/dfb0e5b))

## [89.3.0] — 2026-12-30

- docs synced ([daa9a80](https://github.com/foldrun-io/foldrun-cli/commit/daa9a80))

### docs synced

- CloudAgent's copy ([69c47e1](https://github.com/foldrun-io/foldrun-cli/commit/69c47e1))

### fix usage meters

- say what subscription credits pay beside the standard rates ([a920130](https://github.com/foldrun-io/foldrun-cli/commit/a920130))

### usage meters

- a tighter test, docs synced ([689287d](https://github.com/foldrun-io/foldrun-cli/commit/689287d))

## [89.2.0] — 2026-12-30

### deps

- @foldrun/core 102.2.0 ([2d22822](https://github.com/foldrun-io/foldrun-cli/commit/2d22822))

### report

- a try that failed because of us says it was not charged; docs synced (FOL-662) ([762b7f8](https://github.com/foldrun-io/foldrun-cli/commit/762b7f8))

## [89.1.0] — 2026-12-30

- A killed cloud job gives back its last words (FOL-371); -p --yes covers a sub-agent that changes files (FOL-738) ([5fdb8b2](https://github.com/foldrun-io/foldrun-cli/commit/5fdb8b2))

### Docs synced

- --yes covers a sub-agent (FOL-738) ([7010655](https://github.com/foldrun-io/foldrun-cli/commit/7010655))

### test

- the dropped-socket test gives a busy computer time to answer ([4d7c756](https://github.com/foldrun-io/foldrun-cli/commit/4d7c756))

## [89.0.1] — 2026-12-30

### docs

- sync how-it-works ([885dd9d](https://github.com/foldrun-io/foldrun-cli/commit/885dd9d))

## [89.0.0] — 2026-12-30

### Breaking changes

- the CLI now runs on @foldrun/core 102.0.0, a new major. (9089e10)

- The two list tests follow the new flag and test file ([b2ea3e7](https://github.com/foldrun-io/foldrun-cli/commit/b2ea3e7))

### deps

- @foldrun/core 102.1.0 ([5bb4993](https://github.com/foldrun-io/foldrun-cli/commit/5bb4993))
- @foldrun/core 102.0.0 ([9089e10](https://github.com/foldrun-io/foldrun-cli/commit/9089e10))

### docs

- the bundled copy follows foldrun-docs (credits, the Anthropic SDK, PDF size) ([46c88e1](https://github.com/foldrun-io/foldrun-cli/commit/46c88e1))
- generate's data and archive formats, from foldrun-docs ([da0ba02](https://github.com/foldrun-io/foldrun-cli/commit/da0ba02))

### Quiet refusals

- the file tools' alone, MultiEdit's too (Codex, FOL-355) ([fe1c23b](https://github.com/foldrun-io/foldrun-cli/commit/fe1c23b))

### Test

- the prompt is back before /quit (FOL-630) ([8bc74c2](https://github.com/foldrun-io/foldrun-cli/commit/8bc74c2))

### The coding agent

- a typed /compact runs no tool, quieter notes, clearer refusals (FOL-630, 355, 360, 371, 435, 512, 522) ([bc0d114](https://github.com/foldrun-io/foldrun-cli/commit/bc0d114))

## [88.2.1] — 2026-12-30

### deps

- @foldrun/core 101.1.0 ([0014967](https://github.com/foldrun-io/foldrun-cli/commit/0014967))

## [88.2.0] — 2026-12-29

- koder on a computer offers code_execution again: the rename from code_run had hidden it (FOL-759) ([b183cd7](https://github.com/foldrun-io/foldrun-cli/commit/b183cd7))

### deps

- @foldrun/core 101.0.0 ([9201f46](https://github.com/foldrun-io/foldrun-cli/commit/9201f46))

### docs

- sessions without --to, from foldrun-docs ([f4fa54c](https://github.com/foldrun-io/foldrun-cli/commit/f4fa54c))

### generate

- tar and gz take files, as zip does (FOL-288) ([ab2cfec](https://github.com/foldrun-io/foldrun-cli/commit/ab2cfec))

### koder

- code_execution is denied by either of its old names, whichever the gateway says (Codex) ([3014de4](https://github.com/foldrun-io/foldrun-cli/commit/3014de4))

### session_send

- a session of this computer alone is known by its whole id; the lookup ends with the request (Codex) ([e8a36b5](https://github.com/foldrun-io/foldrun-cli/commit/e8a36b5))
- looked up before the person is asked; terminal tests no longer depend on this computer's free memory ([03d8113](https://github.com/foldrun-io/foldrun-cli/commit/03d8113))
- a name or the start of an id is answered with the id; a message no listed session will read is said so (FOL-529) ([aec4a51](https://github.com/foldrun-io/foldrun-cli/commit/aec4a51))

### sessions

- an empty --to is refused, an id found whole is used as it is; batches: no temporary folder left by a refused download ([a3cdcaa](https://github.com/foldrun-io/foldrun-cli/commit/a3cdcaa))
- no uniqueness from an id's look; a local session counts only when it is this organization's (Codex) ([5360a4d](https://github.com/foldrun-io/foldrun-cli/commit/5360a4d))
- only a whole id picks its project; parts of ids and names need --to (Codex) ([2248a7f](https://github.com/foldrun-io/foldrun-cli/commit/2248a7f))
- one sign-in throughout; a part that fits several, or a Claude session's inbox, is refused (Codex) ([61ca64e](https://github.com/foldrun-io/foldrun-cli/commit/61ca64e))
- an unlisted inbox stays readable, with a note; no aim by an uncertain match (Codex) ([1629bf5](https://github.com/foldrun-io/foldrun-cli/commit/1629bf5))
- only this sign-in's local sessions; no guess past an unread project; --take uses the whole id; a long list proves nothing (Codex) ([df50d95](https://github.com/foldrun-io/foldrun-cli/commit/df50d95))
- no --to finds the project that holds the session, lists every project, and says when nobody knows the id (FOL-528) ([fc0a749](https://github.com/foldrun-io/foldrun-cli/commit/fc0a749))

### test

- code_execution is shown as Run, core's title for it ([ac40d1b](https://github.com/foldrun-io/foldrun-cli/commit/ac40d1b))

## [88.1.3] — 2026-12-29

- fix(deps): node-forge 1.4.4 -> 1.5.0 (CVE-2026-159117, CVE-2026-161164) ([2a95934](https://github.com/foldrun-io/foldrun-cli/commit/2a95934))

### Docs

- the bundled copy follows foldrun-docs (approve alone, web vendors) ([2ab1f32](https://github.com/foldrun-io/foldrun-cli/commit/2ab1f32))

### fix

- /usage says what the plan's credits pay for everything but Claude [skip ci] ([364cd14](https://github.com/foldrun-io/foldrun-cli/commit/364cd14))

## [88.1.2] — 2026-12-28

- build(deps): bump js-yaml from 3.15.2 to 4.3.3 ([737e71e](https://github.com/foldrun-io/foldrun-cli/commit/737e71e))
- build(deps): bump the actions group across 1 directory with 2 updates ([ae127d3](https://github.com/foldrun-io/foldrun-cli/commit/ae127d3))

### deps

- @foldrun/core 100.6.0 ([6f7c697](https://github.com/foldrun-io/foldrun-cli/commit/6f7c697))
- js-yaml 4 (load is the safe one now) ([ebd46eb](https://github.com/foldrun-io/foldrun-cli/commit/ebd46eb))

### docs

- CloudAgent's text messages, receipts, and today's docs ([d51fde1](https://github.com/foldrun-io/foldrun-cli/commit/d51fde1))

### test

- the account folder tests are two files, each well inside CI's limit ([5b55ec5](https://github.com/foldrun-io/foldrun-cli/commit/5b55ec5))
- the git environment test sets its keys one by one, as Node 24.24 needs (#1038) [skip ci] ([c200367](https://github.com/foldrun-io/foldrun-cli/commit/c200367))

## [88.1.1] — 2026-12-28

### fix

- our commands in Claude Code answer without its "operation blocked by hook" title (#1036) ([4acc1b1](https://github.com/foldrun-io/foldrun-cli/commit/4acc1b1))

## [88.1.0] — 2026-12-28

- The wallet's words for the new plans (#1034) ([3239a79](https://github.com/foldrun-io/foldrun-cli/commit/3239a79))

## [88.0.0] — 2026-12-28

### Breaking changes

- the foldrun npm package no longer installs the `koder` command; cloudagent is its own program, from cloudagent.ir. An installed `koder` keeps working (4ab086d)

- a reply that stops halfway no longer leaves the coding agent waiting for ever on Node.js 22: it says the connection was cut
- fix(cloud): a home folder this person may not read does not stop /cloud with an error ([1d64149](https://github.com/foldrun-io/foldrun-cli/commit/1d64149))
- test(billing): the brand is not read from the developer's own saved site ([30fba2c](https://github.com/foldrun-io/foldrun-cli/commit/30fba2c))
- test(browser): the brand is not read from the developer's own saved site ([6d70ea3](https://github.com/foldrun-io/foldrun-cli/commit/6d70ea3))
- install.ps1 leaves no folder behind; the browser's instructions keep a person's folder names ([d5ef051](https://github.com/foldrun-io/foldrun-cli/commit/d5ef051))
- cloudagent comes from cloudagent.ir, never the npm registry; npm's copy only under a scoped name ([f476525](https://github.com/foldrun-io/foldrun-cli/commit/f476525))
- CloudAgent's words in every line and MCP answer; Codex's findings on the split ([d57589b](https://github.com/foldrun-io/foldrun-cli/commit/d57589b))
- fix(claude): the answer to /usage and the like says that "blocked" is only Claude Code's title (FOL-824) ([b1712ef](https://github.com/foldrun-io/foldrun-cli/commit/b1712ef))
- docs copy and help snapshot after today's main ([7018f91](https://github.com/foldrun-io/foldrun-cli/commit/7018f91))
- fix(claude): Desktop's own names, exactly (FOL-824) ([c5c1593](https://github.com/foldrun-io/foldrun-cli/commit/c5c1593))
- fix(claude): Desktop is known by the name it gives itself (FOL-824) ([140b9e0](https://github.com/foldrun-io/foldrun-cli/commit/140b9e0))
- fix(update): a check that cannot start never ends an app's server (FOL-824) ([ec2d852](https://github.com/foldrun-io/foldrun-cli/commit/ec2d852))
- fix(claude): Desktop's refresh keeps its own clock and is handed no key (FOL-824) ([ca8de3e](https://github.com/foldrun-io/foldrun-cli/commit/ca8de3e))
- fix(claude): only a session Desktop started updates, and its try never holds back the model rows (FOL-824) ([101c9f3](https://github.com/foldrun-io/foldrun-cli/commit/101c9f3))
- fix(claude): a new version and its commands reach people who use only Claude Desktop (FOL-824) ([ace166e](https://github.com/foldrun-io/foldrun-cli/commit/ace166e))
- changelog prints the notes written for customers ([eb0e432](https://github.com/foldrun-io/foldrun-cli/commit/eb0e432))
- fix(browser): the opened address is named as typed ([360ee26](https://github.com/foldrun-io/foldrun-cli/commit/360ee26))
- fix(update): only a newer version is said to be on its way ([42cc3b0](https://github.com/foldrun-io/foldrun-cli/commit/42cc3b0))
- fix(browser): koder browser names koder, not foldrun, for CloudAgent ([c606417](https://github.com/foldrun-io/foldrun-cli/commit/c606417))
- fix(update): never a ready version past what the service supports ([2b65ca2](https://github.com/foldrun-io/foldrun-cli/commit/2b65ca2))
- fix(update): a version that is ready is said before a held one ([f0de98f](https://github.com/foldrun-io/foldrun-cli/commit/f0de98f))
- fix(cli): a held update and /status speak in the customer's words (FOL-824) ([dcda434](https://github.com/foldrun-io/foldrun-cli/commit/dcda434))
- fix(claude): /design works in Claude Desktop, and a schedule's times are on its own clock (FOL-824) ([313cad8](https://github.com/foldrun-io/foldrun-cli/commit/313cad8))
- fix(cloud): the folders that hold drives are refused too (FOL-824) ([c7c7d42](https://github.com/foldrun-io/foldrun-cli/commit/c7c7d42))
- fix(cloud): settings in anybody's home stay out, and /teleport names the folder it applies to (FOL-824) ([48f01fe](https://github.com/foldrun-io/foldrun-cli/commit/48f01fe))
- fix(cloud): other people's homes, linked key folders and Terraform state stay out (FOL-824) ([38650ed](https://github.com/foldrun-io/foldrun-cli/commit/38650ed))
- fix(cloud): PuTTY and DER keys, and a Windows home's settings seen from WSL, stay out (FOL-824) ([9a47cde](https://github.com/foldrun-io/foldrun-cli/commit/9a47cde))
- test(gateway): the PowerShell hook test does not depend on this computer's git (FOL-824) ([af5ebb5](https://github.com/foldrun-io/foldrun-cli/commit/af5ebb5))
- fix(cloud): keys of any case and settings folders stay out; Windows hooks name PowerShell without Git Bash (FOL-824) ([349c434](https://github.com/foldrun-io/foldrun-cli/commit/349c434))
- fix(cloud): a plain folder's mixed line endings go as they are, and gpg keys stay out (FOL-824) ([78df28b](https://github.com/foldrun-io/foldrun-cli/commit/78df28b))
- feat(cloud): /cloud works in a folder that is not a git repository (FOL-824) ([a7f33f9](https://github.com/foldrun-io/foldrun-cli/commit/a7f33f9))

### billing

- say the balance is not shown to a key limited to some projects [skip ci] ([f8c5e36](https://github.com/foldrun-io/foldrun-cli/commit/f8c5e36))

### cli

- an install that took over a dead lock leaves no file of it ([f1c590d](https://github.com/foldrun-io/foldrun-cli/commit/f1c590d))
- what the move needs at a start is one call; foldrun's own command carries no marks ([ec6c411](https://github.com/foldrun-io/foldrun-cli/commit/ec6c411))
- the second review of the two packages: whose account, one install at a time, koder's version ([f0d4ca7](https://github.com/foldrun-io/foldrun-cli/commit/f0d4ca7))
- the review's findings on the two packages ([80a2a59](https://github.com/foldrun-io/foldrun-cli/commit/80a2a59))
- a new folder and check's findings say the package's own command ([bb2da26](https://github.com/foldrun-io/foldrun-cli/commit/bb2da26))
- two packages, foldrun and cloudagent, from one source ([4ab086d](https://github.com/foldrun-io/foldrun-cli/commit/4ab086d))

### deps

- @foldrun/core 100.5.0; the terminal tests and the Windows check know the new names ([01d0bf1](https://github.com/foldrun-io/foldrun-cli/commit/01d0bf1))

### docs copy

- What's new, Ask AI, deleting a project [skip ci] ([a2dd7d0](https://github.com/foldrun-io/foldrun-cli/commit/a2dd7d0))
- the welcome gift is 100 credits [skip ci] ([90542c5](https://github.com/foldrun-io/foldrun-cli/commit/90542c5))

### Help snapshot

- changelog's new line [skip ci] ([e914d7f](https://github.com/foldrun-io/foldrun-cli/commit/e914d7f))

### old-package

- settings that cannot be read may still start it, so it stays ([31d797c](https://github.com/foldrun-io/foldrun-cli/commit/31d797c))
- npm and process lines as Windows writes them ([2221389](https://github.com/foldrun-io/foldrun-cli/commit/2221389))

### test

- the sandbox's temp folder is FOLDRUN_SANDBOX_TMP outside it ([4a621f6](https://github.com/foldrun-io/foldrun-cli/commit/4a621f6))

### The name koder is retired

- the command is cloudagent, foldrun's stays foldrun code ([db9e1e1](https://github.com/foldrun-io/foldrun-cli/commit/db9e1e1))

### The old koder package stays

- src/old-package.mjs taken out ([9fadb8d](https://github.com/foldrun-io/foldrun-cli/commit/9fadb8d))

## [87.0.1] — 2026-12-28

- fix(git): only this repository's address ([63efedf](https://github.com/foldrun-io/foldrun-cli/commit/63efedf))
- fix(git): the clone's sign-in is set for the organization's address only ([e83484a](https://github.com/foldrun-io/foldrun-cli/commit/e83484a))
- fix(git): CloudAgent clones from its API address, and the key stays out of the computer's keychain ([457f5ed](https://github.com/foldrun-io/foldrun-cli/commit/457f5ed))

## [87.0.0] — 2026-12-28

### Breaking changes

- cloud code tool calls POST /v1/code_execution (retire code_run) (#1000) [skip ci] (cb2d64d)
- the CLI now runs on @foldrun/core 100.1.0, a new major. (6468e62)
- a script that passes a flag its command never read fails (da214c2)
- the CLI now runs on @foldrun/core 99.0.0, a new major. (8946a4e)
- the CLI now runs on @foldrun/core 98.0.0, a new major. (166dcd6)
- the CLI now runs on @foldrun/core 97.0.0, a new major. (d8dab5b)
- the CLI now runs on @foldrun/core 96.0.0, a new major. (366835e)
- deploy stops, or asks at a terminal, when it would replace files changed on the platform since this folder's last deploy or pull; scripts need `foldrun pull` first, or --yes. pull inside a --flat folder is refused. (b9df70e)
- pull inside a --flat folder is refused; it used to write ../projects/<name>. (25113c1)
- the CLI now runs on @foldrun/core 95.0.0, a new major. (0cefa40)

### New in the public API

- `foldrun support`
- `foldrun support open`
- `foldrun support show`
- `foldrun support file`
- `foldrun snapshot list`
- `foldrun snapshot rm`
- `foldrun projects folders`
- `foldrun gateway usage`
- `foldrun gateway status`
- `foldrun gateway upgrade`
- `foldrun gateway limits`
- `foldrun gateway privacy`
- `foldrun gateway feedback`
- `foldrun gateway login`
- `foldrun gateway logout`
- `foldrun gateway cloud start`
- `foldrun gateway cloud review`
- `foldrun gateway cloud motion`
- `foldrun gateway cloud schedule`
- `foldrun gateway cloud projects`
- the `--category` flag
- the `--severity` flag
- the `--solved` flag
- the `--prompt` flag
- the `--replace` flag

- fix(routes): dev's CloudAgent dashboard names dev's API ([11c2f4c](https://github.com/foldrun-io/foldrun-cli/commit/11c2f4c))
- fix(web): generate works against the real service ([d22bd35](https://github.com/foldrun-io/foldrun-cli/commit/d22bd35))
- fix(web): generate/extract review fixes (#1004) [skip ci] ([10c5e6c](https://github.com/foldrun-io/foldrun-cli/commit/10c5e6c))
- fix(web): say up front that the cloud browser has no get or extract step [skip ci] ([729f7e5](https://github.com/foldrun-io/foldrun-cli/commit/729f7e5))
- feat(mcp): code_execution in koder mcp --web for Claude Code (#999) [skip ci] ([5e9d671](https://github.com/foldrun-io/foldrun-cli/commit/5e9d671))
- fix(code): a file made in foldrun's own folder in the same instant as the last look is refused on Linux too ([cd516a6](https://github.com/foldrun-io/foldrun-cli/commit/cd516a6))
- One wallet's pages are published only once production sells on it ([7ebe141](https://github.com/foldrun-io/foldrun-cli/commit/7ebe141))
- [skip ci] The pre-push temp folder by its real name ([98a6fed](https://github.com/foldrun-io/foldrun-cli/commit/98a6fed))
- [skip ci] Merge main; docs copy ([cdddc5e](https://github.com/foldrun-io/foldrun-cli/commit/cdddc5e))
- [skip ci] The local checks clean up their own temporary files ([c851712](https://github.com/foldrun-io/foldrun-cli/commit/c851712))
- [skip ci] The browser on this computer takes the page's environment, or refuses by name ([d4c4c94](https://github.com/foldrun-io/foldrun-cli/commit/d4c4c94))
- [skip ci] docs copy: the inbox's answer ids ([a631f5a](https://github.com/foldrun-io/foldrun-cli/commit/a631f5a))
- [skip ci] The CLI starts lighter: the browser's person-turn code loads when it is asked for ([d86a4ab](https://github.com/foldrun-io/foldrun-cli/commit/d86a4ab))
- [skip ci] docs copy: CloudAgent's codes go through Melipayamak (FOL-531) ([c1292ba](https://github.com/foldrun-io/foldrun-cli/commit/c1292ba))
- [skip ci] docs copy: auto mode through the gateway ([95dcf33](https://github.com/foldrun-io/foldrun-cli/commit/95dcf33))
- [skip ci] The CLI is published only when production runs the platform it needs ([1589b50](https://github.com/foldrun-io/foldrun-cli/commit/1589b50))
- docs and the flag list follow main ([7cc0f5e](https://github.com/foldrun-io/foldrun-cli/commit/7cc0f5e))
- docs and the flag list follow the joined branches ([ed11fa1](https://github.com/foldrun-io/foldrun-cli/commit/ed11fa1))
- /motion asks for the memory a render needs, and a failed cloud job says why ([28d3603](https://github.com/foldrun-io/foldrun-cli/commit/28d3603))
- snapshot list and snapshot rm ([a2cdf0b](https://github.com/foldrun-io/foldrun-cli/commit/a2cdf0b))
- koder registers its session again until it is, and no longer guesses where another session is open (FOL-611) ([bf823cb](https://github.com/foldrun-io/foldrun-cli/commit/bf823cb))
- approve, approvals, run: a start an agent.before hook holds (FOL-794) ([f159cd6](https://github.com/foldrun-io/foldrun-cli/commit/f159cd6))
- Bundled docs follow foldrun-docs ([94371b5](https://github.com/foldrun-io/foldrun-cli/commit/94371b5))
- Skills in step with the gallery ([7414405](https://github.com/foldrun-io/foldrun-cli/commit/7414405))
- The review's findings: files stay in their folder, the price first, a busy engine waited for, exact numbers ([7417840](https://github.com/foldrun-io/foldrun-cli/commit/7417840))
- Docs and skills as of the engine ([7dcefbf](https://github.com/foldrun-io/foldrun-cli/commit/7dcefbf))
- /slides, /design and /whiteboard in Claude Code, from the gallery's own skills ([10e1932](https://github.com/foldrun-io/foldrun-cli/commit/10e1932))
- /schedule reads its times through core's public door; docs in sync ([888f752](https://github.com/foldrun-io/foldrun-cli/commit/888f752))
- Claude Code's commands: a person's own skill keeps its command when its name is in its own header ([99b5ce8](https://github.com/foldrun-io/foldrun-cli/commit/99b5ce8))
- Claude Code's commands: a project's own is found wherever Claude has moved to; a sign-in's failure is told once and truly ([46f95c5](https://github.com/foldrun-io/foldrun-cli/commit/46f95c5))
- Claude Code's commands: a project's own is never acted on, links kept, the refresh runs by itself ([d680c87](https://github.com/foldrun-io/foldrun-cli/commit/d680c87))
- Claude Code's /model lists what the key can call now; /login proven end to end ([7436d99](https://github.com/foldrun-io/foldrun-cli/commit/7436d99))
- Claude Code's account commands answered by our platform: /status, /upgrade, /usage-credits, /feedback, /bug, /login, /logout, and every model in /model ([c99b103](https://github.com/foldrun-io/foldrun-cli/commit/c99b103))
- Bundled docs follow docs/first-result-with-cli ([715dc43](https://github.com/foldrun-io/foldrun-cli/commit/715dc43))
- Bundled docs follow main's docs ([a3ff6e9](https://github.com/foldrun-io/foldrun-cli/commit/a3ff6e9))
- The coding-agent prompt clears only the example files a new folder came with ([aa4040a](https://github.com/foldrun-io/foldrun-cli/commit/aa4040a))
- Bundled docs follow main's docs ([8e7445f](https://github.com/foldrun-io/foldrun-cli/commit/8e7445f))
- The coding-agent prompt asks for the timezone and names every example to replace ([423d918](https://github.com/foldrun-io/foldrun-cli/commit/423d918))
- deploy asks unless git proves the platform's version is already here ([b9df70e](https://github.com/foldrun-io/foldrun-cli/commit/b9df70e))
- pull never loses memory, state or browser edits ([25113c1](https://github.com/foldrun-io/foldrun-cli/commit/25113c1))
- One text box for Ask AI and your own coding agent; a deploy asks before it replaces browser edits ([02ab69f](https://github.com/foldrun-io/foldrun-cli/commit/02ab69f))
- First deploy of a fresh init folder asks before it replaces an existing project ([9ab7c0f](https://github.com/foldrun-io/foldrun-cli/commit/9ab7c0f))
- /usage in Claude Code shows the plan, limits and credits of the key it uses ([38f5bc7](https://github.com/foldrun-io/foldrun-cli/commit/38f5bc7))

### /cloud

- apply from the repository's top, leave out what git hides, PowerShell, a job's answer marked ([a917e2b](https://github.com/foldrun-io/foldrun-cli/commit/a917e2b))

### /motion

- its help, its place in the setup's list and the surfaces snapshot ([9a4b160](https://github.com/foldrun-io/foldrun-cli/commit/9a4b160))

### /motion in Claude Code

- a video made in the cloud and brought into the folder ([50517dc](https://github.com/foldrun-io/foldrun-cli/commit/50517dc))

### Assistant

- finish-setup card, test run, News to Telegram starter ([194be44](https://github.com/foldrun-io/foldrun-cli/commit/194be44))

### backups

- say how the hosted platform is backed up, not a nightly archive ([0ee956a](https://github.com/foldrun-io/foldrun-cli/commit/0ee956a))

### Billing

- a dated top-up shows its end on the older terms too; the wallet's own credit rate; docs ([d7d82fa](https://github.com/foldrun-io/foldrun-cli/commit/d7d82fa))

### browser first

- the browser Claude uses first, asked once, said once, saved from the app too ([19519f9](https://github.com/foldrun-io/foldrun-cli/commit/19519f9))

### Claude Code

- the review's findings on /ultrareview and /rate-limit-options fixed ([0fcc821](https://github.com/foldrun-io/foldrun-cli/commit/0fcc821))
- /ultrareview, /rate-limit-options, /privacy-settings and /install-github-app on our platform ([831f111](https://github.com/foldrun-io/foldrun-cli/commit/831f111))
- /autofix-pr, /remote-env and /web-setup on our platform ([96328f2](https://github.com/foldrun-io/foldrun-cli/commit/96328f2))
- /schedule runs a task in the cloud at set times ([04742fd](https://github.com/foldrun-io/foldrun-cli/commit/04742fd))
- /cloud and /teleport run on our platform ([9c5c282](https://github.com/foldrun-io/foldrun-cli/commit/9c5c282))

### Claude Code cloud commands

- nine reviewed findings fixed ([c3791b6](https://github.com/foldrun-io/foldrun-cli/commit/c3791b6))
- only a job id and a project, and the commands they print can be typed ([482cc66](https://github.com/foldrun-io/foldrun-cli/commit/482cc66))

### cli

- a flag a command does not take stops it before anything runs ([da214c2](https://github.com/foldrun-io/foldrun-cli/commit/da214c2))

### deps

- @foldrun/core 100.4.0 ([4a8c70d](https://github.com/foldrun-io/foldrun-cli/commit/4a8c70d))
- @foldrun/core 100.3.0 ([8d92aee](https://github.com/foldrun-io/foldrun-cli/commit/8d92aee))
- @foldrun/core 100.2.0 ([681d6fb](https://github.com/foldrun-io/foldrun-cli/commit/681d6fb))
- @foldrun/core 100.1.0 ([6468e62](https://github.com/foldrun-io/foldrun-cli/commit/6468e62))
- @foldrun/core 99.3.4 ([ced76b6](https://github.com/foldrun-io/foldrun-cli/commit/ced76b6))
- @foldrun/core 99.3.3 ([2b85df1](https://github.com/foldrun-io/foldrun-cli/commit/2b85df1))
- @foldrun/core 99.3.2 ([c8c4429](https://github.com/foldrun-io/foldrun-cli/commit/c8c4429))
- @foldrun/core 99.3.1 ([7cdf3d8](https://github.com/foldrun-io/foldrun-cli/commit/7cdf3d8))
- @foldrun/core 99.3.0 ([1ae1d6f](https://github.com/foldrun-io/foldrun-cli/commit/1ae1d6f))
- @foldrun/core 99.2.0 ([3a9fc9a](https://github.com/foldrun-io/foldrun-cli/commit/3a9fc9a))
- @foldrun/core 99.1.0 ([5365d8f](https://github.com/foldrun-io/foldrun-cli/commit/5365d8f))
- @foldrun/core 99.0.0 ([8946a4e](https://github.com/foldrun-io/foldrun-cli/commit/8946a4e))
- @foldrun/core 98.1.0 ([1c005a1](https://github.com/foldrun-io/foldrun-cli/commit/1c005a1))
- @foldrun/core 98.0.0 ([166dcd6](https://github.com/foldrun-io/foldrun-cli/commit/166dcd6))
- @foldrun/core 97.0.0 ([d8dab5b](https://github.com/foldrun-io/foldrun-cli/commit/d8dab5b))
- @foldrun/core 96.2.0 ([c381c6e](https://github.com/foldrun-io/foldrun-cli/commit/c381c6e))
- @foldrun/core 96.1.0 ([c103fa5](https://github.com/foldrun-io/foldrun-cli/commit/c103fa5))
- @foldrun/core 96.0.0 ([366835e](https://github.com/foldrun-io/foldrun-cli/commit/366835e))
- @foldrun/core 95.0.0 ([0cefa40](https://github.com/foldrun-io/foldrun-cli/commit/0cefa40))
- @foldrun/core 94.1.2 ([033926d](https://github.com/foldrun-io/foldrun-cli/commit/033926d))
- @foldrun/core 94.1.1 ([c254c95](https://github.com/foldrun-io/foldrun-cli/commit/c254c95))

### docs

- sync bundled tools.md (provider: browse key) (#994) [skip ci] ([23f8750](https://github.com/foldrun-io/foldrun-cli/commit/23f8750))
- sync bundled tools.md (own/local browser providers + window) (#993) [skip ci] ([1292213](https://github.com/foldrun-io/foldrun-cli/commit/1292213))
- the copy follows foldrun-docs [skip ci] ([8321fd4](https://github.com/foldrun-io/foldrun-cli/commit/8321fd4))
- the copy follows foldrun-docs [skip ci] ([e68b97b](https://github.com/foldrun-io/foldrun-cli/commit/e68b97b))
- the copy follows foldrun-docs [skip ci] ([8ce1a8e](https://github.com/foldrun-io/foldrun-cli/commit/8ce1a8e))
- the copy follows the held docs branch; the flag list with it ([531a772](https://github.com/foldrun-io/foldrun-cli/commit/531a772))
- the bundled copy, from foldrun-docs main [skip ci] ([956c549](https://github.com/foldrun-io/foldrun-cli/commit/956c549))
- the bundled copy, from foldrun-docs main [skip ci] ([ffcd641](https://github.com/foldrun-io/foldrun-cli/commit/ffcd641))
- the bundled copy, from foldrun-docs main [skip ci] ([2ab861a](https://github.com/foldrun-io/foldrun-cli/commit/2ab861a))
- sync the batch limits ([293e864](https://github.com/foldrun-io/foldrun-cli/commit/293e864))
- sync hooks.md (FOL-794) ([522121d](https://github.com/foldrun-io/foldrun-cli/commit/522121d))
- sync api-usage and api from foldrun-docs (FOL-506, FOL-509, FOL-510) ([0d454c7](https://github.com/foldrun-io/foldrun-cli/commit/0d454c7))
- bundled copy synced with foldrun-docs ([e4bda73](https://github.com/foldrun-io/foldrun-cli/commit/e4bda73))

### Docs

- a weekly deck ([4d0ef78](https://github.com/foldrun-io/foldrun-cli/commit/4d0ef78))
- synced with foldrun-docs ([bbd8506](https://github.com/foldrun-io/foldrun-cli/commit/bbd8506))

### feat

- an account skill for Claude Code (#1003) [skip ci] ([361090f](https://github.com/foldrun-io/foldrun-cli/commit/361090f))
- generate, extract, docs as web MCP tools (#1002) [skip ci] ([fb0b93b](https://github.com/foldrun-io/foldrun-cli/commit/fb0b93b))
- cloud code tool calls POST /v1/code_execution (retire code_run) (#1000) [skip ci] ([cb2d64d](https://github.com/foldrun-io/foldrun-cli/commit/cb2d64d))
- our commands under their own names in Claude Desktop ([e8d29c6](https://github.com/foldrun-io/foldrun-cli/commit/e8d29c6))
- session_send says who a message waits for and until when, and lists the project's sessions (FOL-611, FOL-437, FOL-529) ([812c943](https://github.com/foldrun-io/foldrun-cli/commit/812c943))

### First agent

- fixes from the independent review ([0ec55cd](https://github.com/foldrun-io/foldrun-cli/commit/0ec55cd))

### First result

- review fixes; News to Telegram keeps stories whole and checks the bot first ([3fa2c58](https://github.com/foldrun-io/foldrun-cli/commit/3fa2c58))
- what do you want done, preview, prompt for your own coding agent, browser walk ([591bc13](https://github.com/foldrun-io/foldrun-cli/commit/591bc13))

### fix

- PowerShell's output is read as UTF-8, and a stopped goal check always ends (#1014) [skip ci] ([19e2f9f](https://github.com/foldrun-io/foldrun-cli/commit/19e2f9f))
- the project folders code loads only when it is used [skip ci] ([c476cd7](https://github.com/foldrun-io/foldrun-cli/commit/c476cd7))
- /login on a CloudAgent computer opens CloudAgent's sign-in page on the Iran front too ([da5211f](https://github.com/foldrun-io/foldrun-cli/commit/da5211f))
- the site's Windows installer is plain ASCII, so a saved copy runs too [skip ci] ([251b522](https://github.com/foldrun-io/foldrun-cli/commit/251b522))
- /logout takes our plugin out of Claude Code's own lists too ([2e35146](https://github.com/foldrun-io/foldrun-cli/commit/2e35146))
- Claude Desktop loads our commands: a plugin source in the settings, not a folder in skills ([168ff41](https://github.com/foldrun-io/foldrun-cli/commit/168ff41))
- browser_wait_for_person without a reason is refused, so the person never reads an empty bar ([e72a592](https://github.com/foldrun-io/foldrun-cli/commit/e72a592))
- what Claude Desktop on Windows showed us (25 Dec) ([addbc13](https://github.com/foldrun-io/foldrun-cli/commit/addbc13))
- hook tests say project; runs --limit without a number is refused plainly ([69b58c6](https://github.com/foldrun-io/foldrun-cli/commit/69b58c6))
- what a real test of the CLI on dev found: wrong answers, exit codes and links ([81cb553](https://github.com/foldrun-io/foldrun-cli/commit/81cb553))
- /cloud on Windows: line endings, no git, a project without a coder, the sign-in's name ([a7ca00f](https://github.com/foldrun-io/foldrun-cli/commit/a7ca00f))
- /autofix-pr reads the comments on lines of code ([8ea6a92](https://github.com/foldrun-io/foldrun-cli/commit/8ea6a92))

### generate --here

- the file saved in this folder, on Claude Code's key ([ab14bde](https://github.com/foldrun-io/foldrun-cli/commit/ab14bde))

### One wallet in credits

- billing, usage, plans, koder's box and notices ([2d8449a](https://github.com/foldrun-io/foldrun-cli/commit/2d8449a))

### plan move-up

- show and bind the fresh-cycle due (one-wallet slice 10) [skip ci] ([2bc24b3](https://github.com/foldrun-io/foldrun-cli/commit/2bc24b3))

### projects folders

- a folder for each project, to open in Claude Desktop (#1010) [skip ci] ([3dd5464](https://github.com/foldrun-io/foldrun-cli/commit/3dd5464))

### Secrets

- a plain text-or-link type, new flows wait for their secrets, failures mail the owner ([e2a5892](https://github.com/foldrun-io/foldrun-cli/commit/e2a5892))

### Snapshots

- fixes from the second review (locks, dates, one parameter) ([d60c9a1](https://github.com/foldrun-io/foldrun-cli/commit/d60c9a1))
- a delete never takes code that is becoming the shared session's (review) ([7d0ee6a](https://github.com/foldrun-io/foldrun-cli/commit/7d0ee6a))

### support

- a --file with no value is asked for, by the switch rule ([7e1c964](https://github.com/foldrun-io/foldrun-cli/commit/7e1c964))

### Support cases

- the mail names the organization, no direction marks in the terminal ([e50062f](https://github.com/foldrun-io/foldrun-cli/commit/e50062f))
- fixes from the review ([7b6d365](https://github.com/foldrun-io/foldrun-cli/commit/7b6d365))
- customers write, operators answer ([0137680](https://github.com/foldrun-io/foldrun-cli/commit/0137680))

### test

- a turn loads core's host-env too; docs synced [skip ci] ([588be73](https://github.com/foldrun-io/foldrun-cli/commit/588be73))
- remove the folders the docs tests make (#1013) [skip ci] ([a19c413](https://github.com/foldrun-io/foldrun-cli/commit/a19c413))
- the live control test's wait is on the steady clock ([449a715](https://github.com/foldrun-io/foldrun-cli/commit/449a715))
- node's own folder is not a word koder chose ([8b614f2](https://github.com/foldrun-io/foldrun-cli/commit/8b614f2))
- a clock set back a little does not fail a wait ([a89d8ca](https://github.com/foldrun-io/foldrun-cli/commit/a89d8ca))
- the Ctrl-C test holds git until the key press was sent ([d7a5c68](https://github.com/foldrun-io/foldrun-cli/commit/d7a5c68))
- a wait is measured on the steady clock ([cd633bc](https://github.com/foldrun-io/foldrun-cli/commit/cd633bc))
- the swapped-file test waits for the file clock to move (Linux) ([f9ed9f5](https://github.com/foldrun-io/foldrun-cli/commit/f9ed9f5))
- the wallet's own small file is part of the CLI's start ([f3178a0](https://github.com/foldrun-io/foldrun-cli/commit/f3178a0))

### Test

- a key is refused as a source ([52af224](https://github.com/foldrun-io/foldrun-cli/commit/52af224))

### Tests

- src holds the skills' folder too ([c9ace8f](https://github.com/foldrun-io/foldrun-cli/commit/c9ace8f))
- the help and tool refusal say the wallet's new words ([4b2c94b](https://github.com/foldrun-io/foldrun-cli/commit/4b2c94b))

### The CLI for the next release

- cloud commands, first result, held starts, lost work [skip ci] ([dbdce51](https://github.com/foldrun-io/foldrun-cli/commit/dbdce51))

### The one-wallet check

- types ([fc5cc04](https://github.com/foldrun-io/foldrun-cli/commit/fc5cc04))

### words

- CloudAgent's MCP server is named cloudagent, as the setup names it (#1011) [skip ci] ([1323db2](https://github.com/foldrun-io/foldrun-cli/commit/1323db2))

## [86.4.0] — 2026-12-23

### New in the public API

- `foldrun gateway usage`

- /usage in Claude Code shows the plan, limits and credits of the key it uses ([38f5bc7](https://github.com/foldrun-io/foldrun-cli/commit/38f5bc7))

### deps

- @foldrun/core 94.1.2 ([033926d](https://github.com/foldrun-io/foldrun-cli/commit/033926d))
- @foldrun/core 94.1.1 ([c254c95](https://github.com/foldrun-io/foldrun-cli/commit/c254c95))

## [86.3.0] — 2026-12-23

- Billing hints name the person's own command ([2830418](https://github.com/foldrun-io/foldrun-cli/commit/2830418))
- fix(mcp --web): no credits says so, apart from the Claude plan, and what still works (#967) ([16b7388](https://github.com/foldrun-io/foldrun-cli/commit/16b7388))

### billing

- plan ultra, and each plan's weekly cap (#966) ([0104409](https://github.com/foldrun-io/foldrun-cli/commit/0104409))

### deps

- @foldrun/core 94.1.0 ([71d2ce7](https://github.com/foldrun-io/foldrun-cli/commit/71d2ce7))
- @foldrun/core 94.0.2 ([79b0540](https://github.com/foldrun-io/foldrun-cli/commit/79b0540))

### docs

- API errors, synced ([8510df5](https://github.com/foldrun-io/foldrun-cli/commit/8510df5))

### koder

- a plan's limit is said with its reset, without a link to buy credits ([b5cfc85](https://github.com/foldrun-io/foldrun-cli/commit/b5cfc85))
- understand plan_window_full, and offer to carry on at the reset ([912fbde](https://github.com/foldrun-io/foldrun-cli/commit/912fbde))

## [86.2.2] — 2026-12-23

- fix(browser): a window opens on Windows with today's platform too (#964) ([4696321](https://github.com/foldrun-io/foldrun-cli/commit/4696321))

## [86.2.1] — 2026-12-23

- fix(mcp --web): a CloudAgent person is told koder's commands, not foldrun's (#962) ([2d6c4b9](https://github.com/foldrun-io/foldrun-cli/commit/2d6c4b9))

## [86.2.0] — 2026-12-23

### New in the public API

- the `--web` flag

- fix(install): clear an interrupted install's leftovers and try npm once more (#958) ([122d99a](https://github.com/foldrun-io/foldrun-cli/commit/122d99a))

### mcp

- --cloud-browser is still there, deprecated for --web (#961) ([63ad95d](https://github.com/foldrun-io/foldrun-cli/commit/63ad95d))

### mcp --web

- web_search, web_fetch and web_browse for an AI app, here first (#960) ([8a90094](https://github.com/foldrun-io/foldrun-cli/commit/8a90094))

## [86.1.0] — 2026-12-23

### New in the public API

- the `--cloud-browser` flag

- feat(mcp): --cloud-browser, the cloud browser for an AI app (#956) ([17b7fea](https://github.com/foldrun-io/foldrun-cli/commit/17b7fea))

## [86.0.0] — 2026-12-23

### Breaking changes

- versioned API change. Needs foldrun-web's 2026-12-29 (a7f45bd)

- feat(api)!: the CLI sends project request names (Foldrun-Version 2026-12-29) (#954) ([a7f45bd](https://github.com/foldrun-io/foldrun-cli/commit/a7f45bd))

## [85.0.0] — 2026-12-23

### Breaking changes

- the CLI now runs on @foldrun/core 94.0.0, a new major. (d9c1386)

- build(deps): bump hono from 4.13.18 to 4.13.28 (#949) ([37fc8cc](https://github.com/foldrun-io/foldrun-cli/commit/37fc8cc))

### deps

- @foldrun/core 94.0.1 ([30fce21](https://github.com/foldrun-io/foldrun-cli/commit/30fce21))
- @foldrun/core 94.0.0 ([d9c1386](https://github.com/foldrun-io/foldrun-cli/commit/d9c1386))

## [84.1.1] — 2026-12-22

### deps

- @foldrun/core 93.3.0 ([9026f77](https://github.com/foldrun-io/foldrun-cli/commit/9026f77))

## [84.1.0] — 2026-12-22

- feat(koder): verify signed site releases (C-2) (#946) ([254fff7](https://github.com/foldrun-io/foldrun-cli/commit/254fff7))

## [84.0.8] — 2026-12-22

- test(code): type after a turn only once the prompt is back (pty flake) (#945) ([e695d7e](https://github.com/foldrun-io/foldrun-cli/commit/e695d7e))
- fix(code): message watch stops on project gone (#947) ([4998900](https://github.com/foldrun-io/foldrun-cli/commit/4998900))

## [84.0.7] — 2026-12-22

### deps

- @foldrun/core 93.2.2 ([113de0e](https://github.com/foldrun-io/foldrun-cli/commit/113de0e))

## [84.0.6] — 2026-12-22

### deps

- @foldrun/core 93.2.1 ([d870fc5](https://github.com/foldrun-io/foldrun-cli/commit/d870fc5))

## [84.0.5] — 2026-12-22

### docs

- sync the out-of-credits message (#942) ([44b4f0b](https://github.com/foldrun-io/foldrun-cli/commit/44b4f0b))

## [84.0.4] — 2026-12-22

### docs

- sync the project/ path spelling from foldrun-docs (#940) ([406b089](https://github.com/foldrun-io/foldrun-cli/commit/406b089))

## [84.0.3] — 2026-12-22

### deps

- @foldrun/core 93.2.0 ([b25206d](https://github.com/foldrun-io/foldrun-cli/commit/b25206d))

## [84.0.2] — 2026-12-22

### deps

- @foldrun/core 93.1.0 ([600b240](https://github.com/foldrun-io/foldrun-cli/commit/600b240))

## [84.0.1] — 2026-12-22

### deps

- @foldrun/core 93.0.1 ([8d52685](https://github.com/foldrun-io/foldrun-cli/commit/8d52685))

## [84.0.0] — 2026-12-22

### Breaking changes

- the CLI now runs on @foldrun/core 93.0.0, a new major. (f4b58af)

### deps

- @foldrun/core 93.0.0 ([f4b58af](https://github.com/foldrun-io/foldrun-cli/commit/f4b58af))

## [83.1.1] — 2026-12-21

- fix(models): name the gateway-only wallet route in the picker (#934) ([3516941](https://github.com/foldrun-io/foldrun-cli/commit/3516941))

## [83.1.0] — 2026-12-21

### New in the public API

- `foldrun generate`

- feat(generate): the generate tool, slice 1 — text to files (txt, md, csv, json, zip, docx, pptx, xlsx, pdf, svg, png) (#932) ([1004603](https://github.com/foldrun-io/foldrun-cli/commit/1004603))

## [83.0.1] — 2026-12-21

### docs

- sync the MCP connector pages (#930) ([f8d4cd1](https://github.com/foldrun-io/foldrun-cli/commit/f8d4cd1))

## [83.0.0] — 2026-12-21

### Breaking changes

- feat(cli): foldrun mcp names its tools area_verb; docs synced (#928) (bbee642)
- the old debate/review names are no longer granted. (8deb8be)

- feat(cli)!: foldrun mcp names its tools area_verb; docs synced (#928) ([bbee642](https://github.com/foldrun-io/foldrun-cli/commit/bbee642))
- feat(cli)!: core 91: tools match Claude Code; model_debate and code_review (#927) ([8deb8be](https://github.com/foldrun-io/foldrun-cli/commit/8deb8be))
- fix(cli): storage put on large files, deploy errors in words, storage text says when a job is not done (#925) ([2e7a130](https://github.com/foldrun-io/foldrun-cli/commit/2e7a130))

### deps

- @foldrun/core 91.1.0 ([c3ca0b3](https://github.com/foldrun-io/foldrun-cli/commit/c3ca0b3))

### test

- turn module ceiling 90 → 97 for core 91's confined file tools; one clock reading in the self-update test (#929) ([0c0f889](https://github.com/foldrun-io/foldrun-cli/commit/0c0f889))

## [82.0.0] — 2026-12-21

### Breaking changes

- the CLI now runs on @foldrun/core 89.0.0, a new major. (661210a)

### deps

- @foldrun/core 89.0.0 ([661210a](https://github.com/foldrun-io/foldrun-cli/commit/661210a))

## [81.2.0] — 2026-12-21

### feat

- wallet calls on Bedrock, every path, IAM, dashboard, CLI, docs (wallet-bedrock slices 4, 7–11) (#922) ([b560147](https://github.com/foldrun-io/foldrun-cli/commit/b560147))

## [81.1.9] — 2026-12-21

### deps

- @foldrun/core 88.2.1 ([9965c8d](https://github.com/foldrun-io/foldrun-cli/commit/9965c8d))

## [81.1.8] — 2026-12-21

### docs

- sync assistant queue expiry (#906) ([419a558](https://github.com/foldrun-io/foldrun-cli/commit/419a558))

## [81.1.7] — 2026-12-21

- build(deps-dev): bump typescript (#912) ([c77bba0](https://github.com/foldrun-io/foldrun-cli/commit/c77bba0))
- build(deps): bump softprops/action-gh-release (#911) ([637b2d0](https://github.com/foldrun-io/foldrun-cli/commit/637b2d0))

## [81.1.6] — 2026-12-21

- fix(cli): open the browser on Windows (rundll32, not the cmd built-in start) (#917) ([da2e808](https://github.com/foldrun-io/foldrun-cli/commit/da2e808))

## [81.1.5] — 2026-12-21

### deps

- @foldrun/core 88.2.0 ([deb3437](https://github.com/foldrun-io/foldrun-cli/commit/deb3437))

## [81.1.4] — 2026-12-21

### docs

- sync (per-organization model requests a minute) (#914) ([01a7a29](https://github.com/foldrun-io/foldrun-cli/commit/01a7a29))

## [81.1.3] — 2026-12-21

### deps

- @foldrun/core 88.1.2 ([68956c5](https://github.com/foldrun-io/foldrun-cli/commit/68956c5))

## [81.1.2] — 2026-12-21

- test(code): a session that does not end fails in 30 s with its screen, not at the 120 s cap (#908) ([f4986a7](https://github.com/foldrun-io/foldrun-cli/commit/f4986a7))

## [81.1.1] — 2026-12-20

### deps

- @foldrun/core 88.1.1 ([9cfd0eb](https://github.com/foldrun-io/foldrun-cli/commit/9cfd0eb))

### docs

- sync api-usage (alias sunset) ([2fc5949](https://github.com/foldrun-io/foldrun-cli/commit/2fc5949))
- sync api-usage (R1 aliases) ([5faaad9](https://github.com/foldrun-io/foldrun-cli/commit/5faaad9))

## [81.1.0] — 2026-12-20

### New in the public API

- the `--control` flag

- fix(cli): report live loads on use; web-warning test follows the cloud Chrome default (FOL-821/822) (#905) ([261b8bb](https://github.com/foldrun-io/foldrun-cli/commit/261b8bb))
- fix(live): respect release status errors and retry delays (FOL-822) ([ace7f34](https://github.com/foldrun-io/foldrun-cli/commit/ace7f34))
- fix(live): reconcile uncertain handback and drop stale grants and downloads (FOL-822) ([e91f644](https://github.com/foldrun-io/foldrun-cli/commit/e91f644))
- Sync session discovery and live picture filters (FOL-822) ([cc0efdd](https://github.com/foldrun-io/foldrun-cli/commit/cc0efdd))
- fix(browse): review round — engine overrides, identity pins, slim recovery, WebMCP live, labels, docs (FOL-821) ([b688dc8](https://github.com/foldrun-io/foldrun-cli/commit/b688dc8))
- Use final live control receipts, recovery and confirmed handback (FOL-822) ([77450e9](https://github.com/foldrun-io/foldrun-cli/commit/77450e9))
- wip(fol-822e): slice as built and fixed by Codex (FOL-822) ([cd01b45](https://github.com/foldrun-io/foldrun-cli/commit/cd01b45))
- wip(fol-821): slice as built and fixed by Codex (FOL-821) ([835a82e](https://github.com/foldrun-io/foldrun-cli/commit/835a82e))

### deps

- @foldrun/core 88.1.0 ([dfaa250](https://github.com/foldrun-io/foldrun-cli/commit/dfaa250))

### fix

- verify live frames and discard interrupted browser claims (FOL-822) ([3fe21af](https://github.com/foldrun-io/foldrun-cli/commit/3fe21af))

## [81.0.0] — 2026-12-20

### Breaking changes

- the CLI now runs on @foldrun/core 88.0.0, a new major. (469996c)

### deps

- @foldrun/core 88.0.0 ([469996c](https://github.com/foldrun-io/foldrun-cli/commit/469996c))

## [80.3.6] — 2026-12-20

### docs

- sync tools.md — browse budget, crash and memory (FOL-820) ([049e6f2](https://github.com/foldrun-io/foldrun-cli/commit/049e6f2))

## [80.3.5] — 2026-12-20

### deps

- @foldrun/core 87.0.0 (Claude-name routing, flow/run-without-bash, Bedrock cache points) ([47589f0](https://github.com/foldrun-io/foldrun-cli/commit/47589f0))
- @foldrun/core 86.5.0 ([4902742](https://github.com/foldrun-io/foldrun-cli/commit/4902742))

### docs

- sync bundled docs (flow budget is a checkpoint; sub-agent jobs and launch caps) (#897) ([8346619](https://github.com/foldrun-io/foldrun-cli/commit/8346619))

## [80.3.4] — 2026-12-20

### docs

- sync checks.md (flow/run-without-bash) ([22aacd4](https://github.com/foldrun-io/foldrun-cli/commit/22aacd4))

## [80.3.3] — 2026-12-20

### deps

- @foldrun/core 86.4.2 ([5a30e7f](https://github.com/foldrun-io/foldrun-cli/commit/5a30e7f))

## [80.3.2] — 2026-12-20

### deps

- @foldrun/core 86.4.1 ([fc49a50](https://github.com/foldrun-io/foldrun-cli/commit/fc49a50))

## [80.3.1] — 2026-12-20

### deps

- @foldrun/core 86.4.0 ([a87739b](https://github.com/foldrun-io/foldrun-cli/commit/a87739b))

### docs

- sync projects.md (links section) (#889) ([55619a5](https://github.com/foldrun-io/foldrun-cli/commit/55619a5))

## [80.3.0] — 2026-12-19

- Show trust limits and spendable credits in billing commands ([180528a](https://github.com/foldrun-io/foldrun-cli/commit/180528a))

## [80.2.0] — 2026-12-19

### New in the public API

- `foldrun source links`

### deps

- @foldrun/core 86.3.0 (source links) ([987bcde](https://github.com/foldrun-io/foldrun-cli/commit/987bcde))

### feat

- inspect local and deployed source links ([e2fdf2d](https://github.com/foldrun-io/foldrun-cli/commit/e2fdf2d))

### test

- CLI surfaces snapshot for source links ([3bfa532](https://github.com/foldrun-io/foldrun-cli/commit/3bfa532))

## [80.1.0] — 2026-12-19

- Skip init remote setup when built-in Git is disabled ([c6b1207](https://github.com/foldrun-io/foldrun-cli/commit/c6b1207))

### deps

- @foldrun/core 86.2.0 ([2f3b727](https://github.com/foldrun-io/foldrun-cli/commit/2f3b727))

### docs

- sync bundled docs for built-in git safety ([2c7a846](https://github.com/foldrun-io/foldrun-cli/commit/2c7a846))

## [80.0.1] — 2026-12-19

- docs(readme): the renamed commands — organization, projects, organization members ([6e92801](https://github.com/foldrun-io/foldrun-cli/commit/6e92801))
- test(shared): count the shared stream once it has arrived ([344fe72](https://github.com/foldrun-io/foldrun-cli/commit/344fe72))

### deps

- @foldrun/core 86.1.4 ([33717a3](https://github.com/foldrun-io/foldrun-cli/commit/33717a3))

## [80.0.0] — 2026-12-19

### Breaking changes

- the CLI now runs on @foldrun/core 86.0.0, a new major. (c511e39)

- Show applicable Fable coverage and ship the field reference ([f0c739a](https://github.com/foldrun-io/foldrun-cli/commit/f0c739a))
- Forget an unconfirmed CLI key under the credential lock ([7668fa9](https://github.com/foldrun-io/foldrun-cli/commit/7668fa9))
- Acknowledge replayable sign-ins after saving the credential ([677b9a0](https://github.com/foldrun-io/foldrun-cli/commit/677b9a0))

### deps

- @foldrun/core 86.1.0 ([6020d31](https://github.com/foldrun-io/foldrun-cli/commit/6020d31))
- @foldrun/core 86.0.0 ([c511e39](https://github.com/foldrun-io/foldrun-cli/commit/c511e39))

## [79.1.0] — 2026-12-19

### New in the public API

- `foldrun storage mv`
- `foldrun project files mv`
- `foldrun library mv`
- the `--no-references` flag

- Sync the project guide for triggered flow renames ([fa0710e](https://github.com/foldrun-io/foldrun-cli/commit/fa0710e))
- Honor rename preview options on the existing source move alias ([2cc8dbb](https://github.com/foldrun-io/foldrun-cli/commit/2cc8dbb))
- Capture rename help for the koder entry point ([ca896af](https://github.com/foldrun-io/foldrun-cli/commit/ca896af))
- Expose rename previews and moves for files, storage and library assets ([cbfc1a3](https://github.com/foldrun-io/foldrun-cli/commit/cbfc1a3))

### test

- CLI surfaces snapshot for the rename option ([d562616](https://github.com/foldrun-io/foldrun-cli/commit/d562616))

## [79.0.0] — 2026-12-19

### Breaking changes

- the CLI now runs on @foldrun/core 85.0.0, a new major. (68d8575)

### deps

- @foldrun/core 85.0.0 ([68d8575](https://github.com/foldrun-io/foldrun-cli/commit/68d8575))

## [78.0.1] — 2026-12-19

### deps

- @foldrun/core 84.0.1 ([dd41c34](https://github.com/foldrun-io/foldrun-cli/commit/dd41c34))

## [78.0.0] — 2026-12-19

### Breaking changes

- the CLI now runs on @foldrun/core 84.0.0, a new major. (d843fd8)

### New in the public API

- the `--land` flag

- Land an agent ref or SHA from project repo ([b4ca4b0](https://github.com/foldrun-io/foldrun-cli/commit/b4ca4b0))
- Keep offline init local and avoid redundant repository requests ([c1aff84](https://github.com/foldrun-io/foldrun-cli/commit/c1aff84))
- Configure the signed-in Git origin for flat Project initialization ([54f0b90](https://github.com/foldrun-io/foldrun-cli/commit/54f0b90))
- Show the Organization repository outside a Project folder ([ad63731](https://github.com/foldrun-io/foldrun-cli/commit/ad63731))
- Verify Git credentials follow the Organization and brand ([eeb029d](https://github.com/foldrun-io/foldrun-cli/commit/eeb029d))
- Keep Git initialization scoped to its target folder ([a1fe6fa](https://github.com/foldrun-io/foldrun-cli/commit/a1fe6fa))
- Initialize and clone Organization repositories with scoped credentials ([0654a22](https://github.com/foldrun-io/foldrun-cli/commit/0654a22))

### deps

- @foldrun/core 84.0.0 ([d843fd8](https://github.com/foldrun-io/foldrun-cli/commit/d843fd8))

## [77.0.0] — 2026-12-19

### Breaking changes

- the CLI now runs on @foldrun/core 83.0.0, a new major. (5af1238)

### New in the public API

- the `--no-deploy-on-push` flag
- the `--confirm-deletes` flag

### deps

- @foldrun/core 83.0.0 ([5af1238](https://github.com/foldrun-io/foldrun-cli/commit/5af1238))

### docs

- sync repository archive limits ([9940122](https://github.com/foldrun-io/foldrun-cli/commit/9940122))
- sync interrupted push deploy recovery ([9c34601](https://github.com/foldrun-io/foldrun-cli/commit/9c34601))

### feat

- deploy on git push from linked GitHub and GitLab repositories ([dc7eb93](https://github.com/foldrun-io/foldrun-cli/commit/dc7eb93))

### fix

- parse repository deploy switches as booleans ([14f0ee8](https://github.com/foldrun-io/foldrun-cli/commit/14f0ee8))

### test

- surfaces snapshot carries the project repo push options ([1840249](https://github.com/foldrun-io/foldrun-cli/commit/1840249))
- refresh repository commands in CLI help snapshot ([8004fbc](https://github.com/foldrun-io/foldrun-cli/commit/8004fbc))

## [76.3.1] — 2026-12-19

### test

- npm test exits once every test has finished (--test-force-exit) (#866) ([6cd565a](https://github.com/foldrun-io/foldrun-cli/commit/6cd565a))

## [76.3.0] — 2026-12-19

### deps

- @foldrun/core 82.4.0 ([9c4899c](https://github.com/foldrun-io/foldrun-cli/commit/9c4899c))

### feat

- move a project to another organization, slice 3 — the copy-and-cutover worker (behind projects.move_execution, off by default) (#864) ([640b9f2](https://github.com/foldrun-io/foldrun-cli/commit/640b9f2))

## [76.2.0] — 2026-12-18

### New in the public API

- `foldrun project move status`
- the `--owner-email` flag

### deps

- @foldrun/core 82.3.0 ([95dba3d](https://github.com/foldrun-io/foldrun-cli/commit/95dba3d))

### feat

- move a project to another organization, slice 2 — offers and consent (behind the "Project move offers" setting, off by default) (#862) ([fc89c18](https://github.com/foldrun-io/foldrun-cli/commit/fc89c18))

## [76.1.0] — 2026-12-18

### New in the public API

- `foldrun project move`
- the `--to-organization` flag

### feat

- foldrun project move --preview (core 82.2.0) (#859) ([98e4e8e](https://github.com/foldrun-io/foldrun-cli/commit/98e4e8e))

## [76.0.3] — 2026-12-18

### fix

- whoami aligns; the unknown-command hint names the command you typed; core 82.1.1 (unknown models warn) (#857) ([2fe01bc](https://github.com/foldrun-io/foldrun-cli/commit/2fe01bc))

## [76.0.2] — 2026-12-18

### test

- the per-file test timeout reads FOLDRUN_TEST_TIMEOUT_MS (default 180 s), so a loaded CI gate can give more (#855) ([cde79a4](https://github.com/foldrun-io/foldrun-cli/commit/cde79a4))

## [76.0.1] — 2026-12-18

### deps

- @foldrun/core 82.1.0 ([5990c17](https://github.com/foldrun-io/foldrun-cli/commit/5990c17))

## [76.0.0] — 2026-12-18

### Breaking changes

- the CLI half of 18 Dec — one key kind, catalogue models in /model, path checks, OAuth presets, organization settings tabs (core 82) (#853) (a3abe0b)
- the CLI now runs on @foldrun/core 82.0.0, a new major. (de102a3)
- the CLI now runs on @foldrun/core 81.0.0, a new major. (c056131)
- the `--gateway` flag is gone (it was never deprecated)
- the `--login` flag is gone (it was never deprecated)
- the `--plan` flag is gone (it was never deprecated)

### deps

- @foldrun/core 82.0.0 ([de102a3](https://github.com/foldrun-io/foldrun-cli/commit/de102a3))
- @foldrun/core 81.0.0 ([c056131](https://github.com/foldrun-io/foldrun-cli/commit/c056131))
- @foldrun/core 80.1.0 ([e632a65](https://github.com/foldrun-io/foldrun-cli/commit/e632a65))

### feat

- the CLI half of 18 Dec — one key kind, catalogue models in /model, path checks, OAuth presets, organization settings tabs (core 82) (#853) ([a3abe0b](https://github.com/foldrun-io/foldrun-cli/commit/a3abe0b))

## [75.0.0] — 2026-12-18

### Breaking changes

- one compute field on agents replaces size: and resources: (settings plan row 12) (#850) (564153f)
- Organization and Project everywhere customers look (owner, 18 Dec 2026) (#849) (aa82362)
- feat(S8): drop the plan pot: plan credit no longer pays the platform (#840) (cd29f57)
- /v1/library routes are removed with no alias. Callers must use the replacement shelf routes. (c6acc73)
- `foldrun account` is gone (it was never deprecated)
- `foldrun account clear compute` is gone (it was never deprecated)
- `foldrun account export` is gone (it was never deprecated)
- `foldrun account limits` is gone (it was never deprecated)
- `foldrun account connections` is gone (it was never deprecated)
- `foldrun account model` is gone (it was never deprecated)
- `foldrun workspace` is gone (it was never deprecated)
- `foldrun workspace clear compute` is gone (it was never deprecated)
- `foldrun workspace repo` is gone (it was never deprecated)
- `foldrun workspace vocabulary` is gone (it was never deprecated)
- `foldrun workspace connections` is gone (it was never deprecated)
- `foldrun secrets workspaces` is gone (it was never deprecated)
- `foldrun workspaces` is gone (it was never deprecated)
- `foldrun workspaces show` is gone (it was never deprecated)
- `foldrun workspaces new` is gone (it was never deprecated)
- `foldrun workspaces demo` is gone (it was never deprecated)
- `foldrun workspaces use` is gone (it was never deprecated)
- `foldrun team` is gone (it was never deprecated)
- `foldrun team invite` is gone (it was never deprecated)
- `foldrun team role` is gone (it was never deprecated)
- `foldrun team access` is gone (it was never deprecated)
- `foldrun team remove` is gone (it was never deprecated)
- `foldrun team invites` is gone (it was never deprecated)
- `foldrun team invites revoke` is gone (it was never deprecated)
- `foldrun team invites resend` is gone (it was never deprecated)
- `foldrun team invites link` is gone (it was never deprecated)
- `foldrun team invites mine` is gone (it was never deprecated)
- `foldrun team git` is gone (it was never deprecated)
- `foldrun accounts` is gone (it was never deprecated)
- `foldrun accounts prune` is gone (it was never deprecated)
- the `--team` flag is gone (it was never deprecated)
- the `--workspaces` flag is gone (it was never deprecated)
- the `--account` flag is gone (it was never deprecated)
- the `--if-workspaces` flag is gone (it was never deprecated)
- the `--tenant` flag is gone (it was never deprecated)

### New in the public API

- `foldrun organization`
- `foldrun organization clear compute`
- `foldrun organization beta on`
- `foldrun organization export`
- `foldrun organization limits`
- `foldrun organization connections`
- `foldrun organization model`
- `foldrun project`
- `foldrun project clear compute`
- `foldrun project repo`
- `foldrun project vocabulary`
- `foldrun project connections`
- `foldrun secrets projects`
- `foldrun projects`
- `foldrun projects show`
- `foldrun projects new`
- `foldrun projects demo`
- `foldrun projects use`
- `foldrun organization members`
- `foldrun organization invite`
- `foldrun organization role`
- `foldrun organization access`
- `foldrun organization remove`
- `foldrun organization invites`
- `foldrun organization invites revoke`
- `foldrun organization invites resend`
- `foldrun organization invites link`
- `foldrun organization invites mine`
- `foldrun organization git`
- `foldrun profiles`
- `foldrun profiles prune`
- the `--organization` flag
- the `--projects` flag
- the `--if-projects` flag
- the `--budget` flag
- the `--caps` flag

- ci(release): a manual dist-tag job, under the trusted publisher npm already knows (#848) ([87175c9](https://github.com/foldrun-io/foldrun-cli/commit/87175c9))
- ci(release): NPM_DIST_TAG holds npm's latest and GitHub's latest release together (#845) ([384b041](https://github.com/foldrun-io/foldrun-cli/commit/384b041))
- fix(update): never update past the CLI the platform runs (#844) ([6cab1d7](https://github.com/foldrun-io/foldrun-cli/commit/6cab1d7))
- feat(S9): welcome credit, 500 credits once per verified email (#843) ([928511f](https://github.com/foldrun-io/foldrun-cli/commit/928511f))
- feat(S8)!: drop the plan pot: plan credit no longer pays the platform (#840) ([cd29f57](https://github.com/foldrun-io/foldrun-cli/commit/cd29f57))

### api

- team shelves at /v1/<kind> (R1c) (#837) ([c6acc73](https://github.com/foldrun-io/foldrun-cli/commit/c6acc73))

### docs

- sync — signing in pages (docs #268) (#847) ([f502b87](https://github.com/foldrun-io/foldrun-cli/commit/f502b87))
- sync the bundled api and api-usage pages with foldrun-docs (#841) ([ed1d49e](https://github.com/foldrun-io/foldrun-cli/commit/ed1d49e))
- API history dates match the API's own versions (#839) ([cdf89c5](https://github.com/foldrun-io/foldrun-cli/commit/cdf89c5))

### feat

- one compute field on agents replaces size: and resources: (settings plan row 12) (#850) ([564153f](https://github.com/foldrun-io/foldrun-cli/commit/564153f))
- model and effort defaults in organization and project AGENTS.md; additions and kept skill rules written down (settings plan rows 10, 11, 18) (#846) ([2cc2e6f](https://github.com/foldrun-io/foldrun-cli/commit/2cc2e6f))
- caps only tighten; core 77.0.0 (settings plan row 9) (#842) ([896fa2b](https://github.com/foldrun-io/foldrun-cli/commit/896fa2b))

### rename

- Organization and Project everywhere customers look (owner, 18 Dec 2026) (#849) ([aa82362](https://github.com/foldrun-io/foldrun-cli/commit/aa82362))

## [74.1.0] — 2026-12-17

### feat

- one header for every file; core 75.0.0 (settings plan row 7) (#835) ([2c107ce](https://github.com/foldrun-io/foldrun-cli/commit/2c107ce))

## [74.0.0] — 2026-12-17

### Breaking changes

- Replace agent scripts: grants and project or library scripts/ programs with folder tools. Skill-local helper scripts remain supported. (1720a77)
- callers of /v1/account/... move to /v1/team/... (defaults: /v1/team/defaults). (e6fc07a)
- the CLI now runs on @foldrun/core 72.0.0, a new major. (012344a)
- settings leave flow lines; retry: {times, model, effort}; core 70.0.0 (rows 6+8) (#828) (64ade50)

### New in the public API

- the `--worker` flag
- the `--critic` flag
- the `--criterion` flag
- the `--candidate` flag
- the `--rubric` flag
- the `--mode` flag
- the `--coordinator` flag
- the `--summary` flag
- the `--summary-instruction` flag

- fix(flow add): refuse flags a pattern would drop, and --off before any insert (FOL-818 follow-up) (#833) ([d40f376](https://github.com/foldrun-io/foldrun-cli/commit/d40f376))
- fix(check): say how much of the project the server scan read (#831) ([cb7ddc1](https://github.com/foldrun-io/foldrun-cli/commit/cb7ddc1))
- feat(flow add): review, compare, workers and routers with any number of cases (FOL-818) (#830) ([8135e4e](https://github.com/foldrun-io/foldrun-cli/commit/8135e4e))

### api

- team routes at /v1/team, team defaults at /v1/team/defaults (R1b) (#832) ([e6fc07a](https://github.com/foldrun-io/foldrun-cli/commit/e6fc07a))

### deps

- @foldrun/core 74.1.0 ([73b91cb](https://github.com/foldrun-io/foldrun-cli/commit/73b91cb))
- @foldrun/core 72.0.0 ([012344a](https://github.com/foldrun-io/foldrun-cli/commit/012344a))

### feat

- drop agent scripts: and the project/library scripts/ kind (#834) ([1720a77](https://github.com/foldrun-io/foldrun-cli/commit/1720a77))
- settings leave flow lines; retry: {times, model, effort}; core 70.0.0 (rows 6+8) (#828) ([64ade50](https://github.com/foldrun-io/foldrun-cli/commit/64ade50))

## [73.0.1] — 2026-12-17

### deps

- @foldrun/core 69.0.1 ([0104573](https://github.com/foldrun-io/foldrun-cli/commit/0104573))

## [73.0.0] — 2026-12-17

### Breaking changes

- callers of /v1/workspaces/... move to /v1/projects/...; scripts using --workspace use --project. (ecf9540)
- the `--workspace` flag is gone (it was never deprecated)

### New in the public API

- the `--project` flag

- test(stream): separate request and idle timing in the R6 stream tests (#826) ([12c518f](https://github.com/foldrun-io/foldrun-cli/commit/12c518f))

### api

- project routes at /v1/projects, project:* scopes, --project (R1a) (#823) ([ecf9540](https://github.com/foldrun-io/foldrun-cli/commit/ecf9540))

## [72.0.0] — 2026-12-17

### Breaking changes

- the CLI now runs on @foldrun/core 69.0.0, a new major. (879482a)

### deps

- @foldrun/core 69.0.0 ([879482a](https://github.com/foldrun-io/foldrun-cli/commit/879482a))

## [71.0.1] — 2026-12-17

### deps

- @foldrun/core 68.1.0 ([edcdf0b](https://github.com/foldrun-io/foldrun-cli/commit/edcdf0b))

## [71.0.0] — 2026-12-17

### Breaking changes

- saved webhook, inbound-mail, event and A2A URLs must be replaced with the new ones (774716e)

### api

- move external deliveries to /v1/inbound/<id> (R2) (#819) ([774716e](https://github.com/foldrun-io/foldrun-cli/commit/774716e))

## [70.0.0] — 2026-12-17

### Breaking changes

- the CLI now runs on @foldrun/core 68.0.0, a new major. (0d9eaf8)

### deps

- @foldrun/core 68.0.0 ([0d9eaf8](https://github.com/foldrun-io/foldrun-cli/commit/0d9eaf8))

## [69.0.0] — 2026-12-17

### Breaking changes

- the CLI now runs on @foldrun/core 67.0.0, a new major. (d83fbee)

### New in the public API

- `foldrun gateway batches create`
- `foldrun gateway batches list`
- `foldrun gateway batches show`
- `foldrun gateway batches cancel`
- `foldrun gateway batches delete`
- `foldrun gateway batches results`
- the `--before-id` flag
- the `--after-id` flag

- feat(gateway): foldrun gateway batches (Message Batches) (#813) ([d5179e1](https://github.com/foldrun-io/foldrun-cli/commit/d5179e1))

### deps

- @foldrun/core 67.0.0 ([d83fbee](https://github.com/foldrun-io/foldrun-cli/commit/d83fbee))

### fix

- skill attachments as bytes (API 2026-12-18), state/memory skills on deploy, koder ${CLAUDE_EFFORT} (#812) ([473e58c](https://github.com/foldrun-io/foldrun-cli/commit/473e58c))

## [68.1.0] — 2026-12-16

### New in the public API

- `foldrun library skills ls`
- the `--source` flag
- the `--title` flag

- feat(skills): foldrun library skills — the Skills API from the CLI (S1) (#815) ([bedcb6c](https://github.com/foldrun-io/foldrun-cli/commit/bedcb6c))

## [68.0.0] — 2026-12-16

### Breaking changes

- the CLI now runs on @foldrun/core 66.0.0, a new major. (7cd406a)

### deps

- @foldrun/core 66.0.0 ([7cd406a](https://github.com/foldrun-io/foldrun-cli/commit/7cd406a))

## [67.2.1] — 2026-12-16

### deps

- @foldrun/core 65.0.1 ([bd7ce55](https://github.com/foldrun-io/foldrun-cli/commit/bd7ce55))

## [67.2.0] — 2026-12-16

### New in the public API

- the `--schema` flag

### feat

- YAML frontmatter the same everywhere — one completion, one vocabulary, a JSON Schema (#808) ([6f5b4f2](https://github.com/foldrun-io/foldrun-cli/commit/6f5b4f2))

### fix

- frontmatter follow-ups — the last review's findings (#810) ([22090db](https://github.com/foldrun-io/foldrun-cli/commit/22090db))

## [67.1.0] — 2026-12-16

- feat(tools): file_extract obeys the same limits as foldrun_extract (anthropic-tools T5) (#806) ([c98f246](https://github.com/foldrun-io/foldrun-cli/commit/c98f246))

### deps

- @foldrun/core 64.1.0 ([6ccb690](https://github.com/foldrun-io/foldrun-cli/commit/6ccb690))

## [67.0.0] — 2026-12-16

### Breaking changes

- the CLI now runs on @foldrun/core 64.0.0, a new major. (3981454)

### deps

- @foldrun/core 64.0.0 ([3981454](https://github.com/foldrun-io/foldrun-cli/commit/3981454))

## [66.0.0] — 2026-12-16

### Breaking changes

- feat(S8): one out-of-credits answer at every door, naming both balances (#803) (77af0d9)
- the CLI now runs on @foldrun/core 63.0.0, a new major. (2e55450)

- feat(S8)!: one out-of-credits answer at every door, naming both balances (#803) ([77af0d9](https://github.com/foldrun-io/foldrun-cli/commit/77af0d9))
- fix(storage): send the upload id back when registering a signed upload (#801) ([f0c9077](https://github.com/foldrun-io/foldrun-cli/commit/f0c9077))

### deps

- @foldrun/core 63.0.1 ([8226aee](https://github.com/foldrun-io/foldrun-cli/commit/8226aee))
- @foldrun/core 63.0.0 ([2e55450](https://github.com/foldrun-io/foldrun-cli/commit/2e55450))

## [65.0.0] — 2026-12-16

### Breaking changes

- the CLI now runs on @foldrun/core 62.0.0, a new major. (57432d2)
- pay as you go can no longer be turned off. (6b7f2e9)
- `foldrun billing pay-as-you-go on` is gone (it was never deprecated)
- the `--no-limit` flag is gone (it was never deprecated)

### New in the public API

- `foldrun billing limit`

- feat(S8)!: no pay-as-you-go switch: credits are always spendable (#800) ([6b7f2e9](https://github.com/foldrun-io/foldrun-cli/commit/6b7f2e9))
- feat(storage): foldrun storage files — the Files API from the CLI (#797) ([7e5560a](https://github.com/foldrun-io/foldrun-cli/commit/7e5560a))
- feat(login): foldrun login approves in the browser — no code to type (#795) ([0033bf3](https://github.com/foldrun-io/foldrun-cli/commit/0033bf3))
- fix(check): a project hook named like a team hook is an error; core 60.0.0 (#794) ([e1db9f1](https://github.com/foldrun-io/foldrun-cli/commit/e1db9f1))

### docs

- sync agents (tool_search, FOL-436), api and cli (sign-in, docs #233) (#799) ([3abe186](https://github.com/foldrun-io/foldrun-cli/commit/3abe186))

### feat

- remove max_output_tokens from flow set, scaffold notes and help; core 62.0.0 (#798) ([57432d2](https://github.com/foldrun-io/foldrun-cli/commit/57432d2))

## [64.0.0] — 2026-12-16

### Breaking changes

- the CLI now runs on @foldrun/core 60.0.0, a new major. (d1d0d2d)

### deps

- @foldrun/core 60.0.0 ([d1d0d2d](https://github.com/foldrun-io/foldrun-cli/commit/d1d0d2d))

## [63.1.0] — 2026-12-16

- feat(update): the daily update takes new majors too, never one this Node cannot run (#791) ([359d7d3](https://github.com/foldrun-io/foldrun-cli/commit/359d7d3))

### docs

- sync api-usage (newer web versions, caller-run tools, tool search on the gateway) (#790) ([0e4a319](https://github.com/foldrun-io/foldrun-cli/commit/0e4a319))

## [63.0.0] — 2026-12-16

### Breaking changes

- the CLI now runs on @foldrun/core 59.0.0, a new major. (a77a192)

- fix(check): name skills kept only in coding tools' folders; core 59.0.0 (#788) ([ecebe88](https://github.com/foldrun-io/foldrun-cli/commit/ecebe88))

### deps

- @foldrun/core 59.0.0 ([a77a192](https://github.com/foldrun-io/foldrun-cli/commit/a77a192))

## [62.0.0] — 2026-12-16

### Breaking changes

- the CLI now runs on @foldrun/core 58.0.0, a new major. (45a6ff8)

### deps

- @foldrun/core 58.0.0 ([45a6ff8](https://github.com/foldrun-io/foldrun-cli/commit/45a6ff8))

## [61.3.0] — 2026-12-16

- feat(approve): decide a gate's opening by its id (FOL-793) (#785) ([6fc1eec](https://github.com/foldrun-io/foldrun-cli/commit/6fc1eec))

## [61.2.0] — 2026-12-16

- feat(api): the CLI speaks API 2026-12-14 and reads every change since 2026-10-01 (#783) ([1986f34](https://github.com/foldrun-io/foldrun-cli/commit/1986f34))

## [61.1.2] — 2026-12-16

### docs

- sync (GET /v1/models and the editor list every catalogue model, docs #226) ([0a75266](https://github.com/foldrun-io/foldrun-cli/commit/0a75266))

## [61.1.1] — 2026-12-15

### deps

- @foldrun/core 57.2.1 ([5222f88](https://github.com/foldrun-io/foldrun-cli/commit/5222f88))

### docs

- sync (media: text and second-model refusals, Codex round 2) ([0a19d93](https://github.com/foldrun-io/foldrun-cli/commit/0a19d93))
- sync, media: text and second-model refusals ([7f32c19](https://github.com/foldrun-io/foldrun-cli/commit/7f32c19))
- sync, who pays a second model and media: text (Codex) ([cb63075](https://github.com/foldrun-io/foldrun-cli/commit/cb63075))
- sync, media: text charged as extract and a Claude second model paid as Claude ([d9cc4aa](https://github.com/foldrun-io/foldrun-cli/commit/d9cc4aa))

## [61.1.0] — 2026-12-15

- feat(account model prices): each model by its provider/model name; plan credit or top-ups (owner, 16 Dec 2026) (#777) ([afee85d](https://github.com/foldrun-io/foldrun-cli/commit/afee85d))

## [61.0.1] — 2026-12-15

- fix(brand): the next-step hints of init, new and hook add are koder's on CloudAgent ([cba8855](https://github.com/foldrun-io/foldrun-cli/commit/cba8855))

### deps

- @foldrun/core 57.2.0 ([6e21c64](https://github.com/foldrun-io/foldrun-cli/commit/6e21c64))

## [61.0.0] — 2026-12-15

### Breaking changes

- the CLI now runs on @foldrun/core 57.1.0, a new major. (6ef0c36)

- fix(cli): status-line panel — a kept answer is stale once one of its windows has reset (Codex round 17) ([ebeff55](https://github.com/foldrun-io/foldrun-cli/commit/ebeff55))
- fix(cli): status-line panel — a model's settings found under its plain name (Codex round 16) ([4e26f5f](https://github.com/foldrun-io/foldrun-cli/commit/4e26f5f))
- fix(cli): status-line panel — the gateway line measured in CloudAgent's words (Codex round 15) ([a0c7bcb](https://github.com/foldrun-io/foldrun-cli/commit/a0c7bcb))
- fix(cli): status-line panel — the gateway's line wraps at its fields, a metered key's budgets as bars (Codex round 14) ([fcaf74a](https://github.com/foldrun-io/foldrun-cli/commit/fcaf74a))
- fix(cli): status-line panel — widths in terminal cells, folder and root may break apart (Codex round 13) ([566c7c0](https://github.com/foldrun-io/foldrun-cli/commit/566c7c0))
- fix(cli): status-line panel — every row breaks between groups before 80 columns (Codex round 12) ([fca7359](https://github.com/foldrun-io/foldrun-cli/commit/fca7359))
- fix(cli): status-line panel — plan bars two a row, under 80 columns (Codex round 11) ([a33f451](https://github.com/foldrun-io/foldrun-cli/commit/a33f451))
- fix(cli): status-line panel loaded only by gateway status-line; CloudAgent test offline (Codex round 10) ([be66639](https://github.com/foldrun-io/foldrun-cli/commit/be66639))
- fix(cli): status-line — no route check without a gateway and a key (Codex round 9) ([4671db4](https://github.com/foldrun-io/foldrun-cli/commit/4671db4))
- fix(cli): status-line panel — Codex round 8: the route check runs every draw, outside the panel's cache ([6ebbca4](https://github.com/foldrun-io/foldrun-cli/commit/6ebbca4))
- fix(cli): status-line panel — Codex round 7: line and bars kept as one answer, CloudAgent's name before colour, exact rounding ([53cadec](https://github.com/foldrun-io/foldrun-cli/commit/53cadec))
- fix(billing): the wallet total and pay-as-you-go words agree with billing; no reset promised; plan_ended reaches koder's hint (Codex round 4) ([07b43ec](https://github.com/foldrun-io/foldrun-cli/commit/07b43ec))
- fix(billing): login_key_unfunded hint (Codex round 4) ([6c50ab5](https://github.com/foldrun-io/foldrun-cli/commit/6c50ab5))
- fix(cli): status-line panel — Codex round 6: a window must give back Claude Code's percentage; line and bars refreshed on one cycle ([92cf644](https://github.com/foldrun-io/foldrun-cli/commit/92cf644))
- fix(cli): status-line panel — Codex round 5: bars kept across cached draws, token counts shown without fresh input ([3a99f24](https://github.com/foldrun-io/foldrun-cli/commit/3a99f24))
- fix(cli): status-line panel — Codex round 4: colours the terminal guard keeps, plan bars from caps only on account answers, the default window when 1% fits both ([26a4b39](https://github.com/foldrun-io/foldrun-cli/commit/26a4b39))
- fix(cli): status-line panel — Codex round 3: a configured window wins when it fits; the Windows smoke session has current_usage ([9cbc1dc](https://github.com/foldrun-io/foldrun-cli/commit/9cbc1dc))
- fix(cli): status-line panel — Codex round 2: window bounded by the model, no total as context, a proxy names no via ([0b9471c](https://github.com/foldrun-io/foldrun-cli/commit/0b9471c))
- fix(billing): pay as you go off makes no claim past what waits on it; no reset promised for a plan that does not renew; plan_ended hint (Codex round 3) ([9cb656e](https://github.com/foldrun-io/foldrun-cli/commit/9cb656e))
- fix(cli): status-line panel — Codex review, and a Windows smoke step ([58e96ba](https://github.com/foldrun-io/foldrun-cli/commit/58e96ba))
- feat(cli): gateway status-line draws Claude Code's full panel on every OS ([c8168cf](https://github.com/foldrun-io/foldrun-cli/commit/c8168cf))
- fix(billing): a held plan on a brand that sells none never says renews; wallet and the saved switch beside it (Codex) ([5f299da](https://github.com/foldrun-io/foldrun-cli/commit/5f299da))
- fix(billing): login_key_retired names the fix: sign in again for a new key ([b45cb1f](https://github.com/foldrun-io/foldrun-cli/commit/b45cb1f))
- fix(billing): a held plan keeps its lines, unreadable is not "top up", the gateway's top_up_required names the fix (Codex) ([eab605f](https://github.com/foldrun-io/foldrun-cli/commit/eab605f))
- feat(billing): billing plans and plan on a team whose brand sells no plan (pay as you go S1) ([5236998](https://github.com/foldrun-io/foldrun-cli/commit/5236998))

### deps

- @foldrun/core 57.1.0 ([6ef0c36](https://github.com/foldrun-io/foldrun-cli/commit/6ef0c36))

### docs

- sync from foldrun-docs (#223 secret files, the status-line row) ([73684f6](https://github.com/foldrun-io/foldrun-cli/commit/73684f6))
- synced from foldrun-docs (pay as you go S1, Codex) ([651aae5](https://github.com/foldrun-io/foldrun-cli/commit/651aae5))

## [60.1.0] — 2026-12-15

- feat(storage): ls marks a file a run saved holding a secret (FOL-808) ([9614ffd](https://github.com/foldrun-io/foldrun-cli/commit/9614ffd))

## [60.0.1] — 2026-12-15

- fix(login): a retry points at the new command's address and code (Codex) ([eefc9fb](https://github.com/foldrun-io/foldrun-cli/commit/eefc9fb))
- fix(login): ten minutes to approve, as the platform now allows; an unapproved code says what to do ([a3b04e5](https://github.com/foldrun-io/foldrun-cli/commit/a3b04e5))

### docs

- sync — ten minutes to approve a sign-in ([8ae1dcb](https://github.com/foldrun-io/foldrun-cli/commit/8ae1dcb))

## [60.0.0] — 2026-12-15

### Breaking changes

- the CLI now runs on @foldrun/core 56.0.0, a new major. (276ea19)

- test(cli): guide tests clear KODER_HOME too (Codex) ([991e201](https://github.com/foldrun-io/foldrun-cli/commit/991e201))
- fix(cli): account AGENTS.md under the two spellings is no change to deploy or diff (Codex) ([8fa59ef](https://github.com/foldrun-io/foldrun-cli/commit/8fa59ef))
- fix(cli): either brand's current rules block is current, and kept; guide tests read no saved site (Codex) ([cfb9318](https://github.com/foldrun-io/foldrun-cli/commit/cfb9318))
- feat(cli): the AGENTS.md rules block teaches the brand's own program ([9b8510c](https://github.com/foldrun-io/foldrun-cli/commit/9b8510c))
- fix(cli): foldrun stays foldrun — no "now called koder" notice for foldrun users ([3d1a3a7](https://github.com/foldrun-io/foldrun-cli/commit/3d1a3a7))

### deps

- @foldrun/core 56.0.0 ([276ea19](https://github.com/foldrun-io/foldrun-cli/commit/276ea19))

### docs

- sync — foldrun users type foldrun code ([e2f8ed3](https://github.com/foldrun-io/foldrun-cli/commit/e2f8ed3))
- sync storage-and-sharing — storage/public/ links serve the checked copy only (FOL-782) ([6f1bf61](https://github.com/foldrun-io/foldrun-cli/commit/6f1bf61))

## [59.4.0] — 2026-12-15

- refactor(code): one paste-key check, in code-session.mjs, used by the prompt and the tests (Codex) ([fbea066](https://github.com/foldrun-io/foldrun-cli/commit/fbea066))
- perf(code): the clipboard reader loads only when Ctrl+V / Alt+V is pressed — an idle session back under its module ceiling (CI 70 > 69) ([721d53c](https://github.com/foldrun-io/foldrun-cli/commit/721d53c))
- fix(code): a helper that cannot start is an answer; a failed type list is said; a Ctrl+C inside a held paste is text; Alt+V leaves no v in a message typed during a turn (Codex) ([a9a0186](https://github.com/foldrun-io/foldrun-cli/commit/a9a0186))
- fix(code): Windows PowerShell by its full path; \\ is a space in a bare Windows path; Ctrl+C stops a clipboard read; nothing joined after a failed read (Codex) ([e431a81](https://github.com/foldrun-io/foldrun-cli/commit/e431a81))
- fix(code): a paste with no end mark ends after a second; ten distinct wslpath runs; decoded clipboard size checked; a stopped read starts no helper; tests portable (Codex) ([5584e01](https://github.com/foldrun-io/foldrun-cli/commit/5584e01))
- fix(code): ~// stays at home; a clipboard path neither quote holds goes as a file: link; a helper's output counts only on exit 0 (Codex) ([a14c6df](https://github.com/foldrun-io/foldrun-cli/commit/a14c6df))
- fix(code): the prompt counts as busy while the clipboard is read; kinds checked on the decoded link and the whole name; a paste's own line breaks kept after a failed read; ten wslpath runs a message (Codex) ([6693950](https://github.com/foldrun-io/foldrun-cli/commit/6693950))
- fix(code): a share checked where the path leads; the paste key found inside a read; a failed read sends no held Enter; wslpath only for kinds read; C:/a\ b unescaped (Codex) ([26af4e3](https://github.com/foldrun-io/foldrun-cli/commit/26af4e3))
- fix(code): a share only with @; keys typed while the clipboard is read wait for it; only a file this read made is removed; one pass over code spans; tests registered and portable (Codex) ([94a6d9a](https://github.com/foldrun-io/foldrun-cli/commit/94a6d9a))
- feat(code): files and screenshots on every system — Windows paths, file: links, and an image pasted from the clipboard ([ba9a426](https://github.com/foldrun-io/foldrun-cli/commit/ba9a426))
- fix(code): kept images make room for a message's own under 32 MiB and 20 images; a failed turn's compacted part keeps no image (Codex) ([78841c4](https://github.com/foldrun-io/foldrun-cli/commit/78841c4))
- fix(code): a failed turn keeps none of its own images, copies counted in what was compacted; 10 kept images (2000 px past 20); /status counts images as images (Codex) ([59dad16](https://github.com/foldrun-io/foldrun-cli/commit/59dad16))
- fix(code): a failed turn drops every image the conversation did not hold before it, a tool's included; a finished exchange is checked, not assumed (Codex) ([938d77c](https://github.com/foldrun-io/foldrun-cli/commit/938d77c))
- fix(code): a failed turn's images go from what the engine compacted too, an empty one included; a finished exchange keeps its images (Codex) ([9cc233a](https://github.com/foldrun-io/foldrun-cli/commit/9cc233a))
- fix(code): at most 50 kept images; a turn that did not finish keeps none of its images (Codex) ([2d4b972](https://github.com/foldrun-io/foldrun-cli/commit/2d4b972))
- fix(code): kept images 8 MB, room for a new prompt's images under 32 MB; only budgeted images left out of the words' count (Codex) ([ad0ee37](https://github.com/foldrun-io/foldrun-cli/commit/ad0ee37))
- fix(code): a screenshot no longer wipes the conversation — images get their own allowance ([02624f1](https://github.com/foldrun-io/foldrun-cli/commit/02624f1))

### docs

- sync from foldrun-docs (koder files on every system) ([add480e](https://github.com/foldrun-io/foldrun-cli/commit/add480e))
- sync from foldrun-docs (MCP address per host, docs #217) ([fb0ea50](https://github.com/foldrun-io/foldrun-cli/commit/fb0ea50))

## [59.3.1] — 2026-12-14

- test(sandbox): hold only once both writers run — the setsid child's group exists only after it starts ([433c3b1](https://github.com/foldrun-io/foldrun-cli/commit/433c3b1))
- test(koder): wait for the shared stream before ending it — the prompt can show first ([2d0d77c](https://github.com/foldrun-io/foldrun-cli/commit/2d0d77c))

## [59.3.0] — 2026-12-14

### New in the public API

- `foldrun import claude`

- fix(import): a skill's own AGENTS.md does not make it a project (Codex) ([665b3e8](https://github.com/foldrun-io/foldrun-cli/commit/665b3e8))
- fix(import): the project check on every way a folder is named; a rebuilt package past 20 MB said before it is sent (Codex) ([e56cc93](https://github.com/foldrun-io/foldrun-cli/commit/e56cc93))
- fix(import): one sign-in for review and apply; a zip with nothing a project imports is refused, not sent (Codex) ([7eb7447](https://github.com/foldrun-io/foldrun-cli/commit/7eb7447))
- fix(import): a package past 50 MB refused before it is read; the sign-in resolved for each request (Codex) ([0812e8e](https://github.com/foldrun-io/foldrun-cli/commit/0812e8e))
- fix(import): the project check never reads through a link (Codex) ([60fbdb6](https://github.com/foldrun-io/foldrun-cli/commit/60fbdb6))
- fix(import): a folder with a SKILL.md and a project's files asks which; conversions shown whole (Codex) ([e638beb](https://github.com/foldrun-io/foldrun-cli/commit/e638beb))
- fix(import): a local-only session asks before a skill leaves for review; every file shown; a dry run fails where the install would (Codex) ([52a4c7c](https://github.com/foldrun-io/foldrun-cli/commit/52a4c7c))
- fix(import): a project known by its own files, not a skill's evals/; a review must carry its files and conversions (Codex) ([bcad666](https://github.com/foldrun-io/foldrun-cli/commit/bcad666))
- fix(import): every conversion shown before the question; a .skill past the limit refused before its list is read; a null error body (Codex) ([3ab547a](https://github.com/foldrun-io/foldrun-cli/commit/3ab547a))
- fix(import): project.md marks a project; a package read differently than classified is refused (Codex) ([0bfd3bb](https://github.com/foldrun-io/foldrun-cli/commit/0bfd3bb))
- fix(import): a package is sent rebuilt from the files its list names; a linked export still imports (Codex) ([65e8a20](https://github.com/foldrun-io/foldrun-cli/commit/65e8a20))
- fix(import): Codex's agents/openai.yaml stays a skill's; project files inside the one folder ask too; a .skill link is never opened (Codex) ([2ded823](https://github.com/foldrun-io/foldrun-cli/commit/2ded823))
- fix(import): nothing sent as a package holds a .env or a .git folder; a top SKILL.md beside a project's files asks which (Codex) ([63dcbc0](https://github.com/foldrun-io/foldrun-cli/commit/63dcbc0))
- fix(import): a zip whose list cannot be read is never sent; library/SKILL.md is a skill; test fixtures removed (Codex) ([191f0b6](https://github.com/foldrun-io/foldrun-cli/commit/191f0b6))
- fix(import): a project folder's SKILL.md stays a package's document; an unreadable zip searched as bytes (Codex) ([974a272](https://github.com/foldrun-io/foldrun-cli/commit/974a272))
- fix(import): a zip's list only from an end record that fits; knowledge/SKILL.md stays a package's; an overwrite review must list what it keeps (Codex) ([b408b0d](https://github.com/foldrun-io/foldrun-cli/commit/b408b0d))
- fix(import): a zip is a package only where core's package reader finds its manifest; a top skill.md in any casing is refused (Codex) ([edca919](https://github.com/foldrun-io/foldrun-cli/commit/edca919))
- fix(import): any casing of skill.md is refused before a package upload; an archive's list is read once from the bytes sent (Codex) ([08c08bc](https://github.com/foldrun-io/foldrun-cli/commit/08c08bc))
- fix(import): an archive is sent rebuilt from the files the reader takes; every .env spelling; a manifest only where core reads one (Codex) ([66e187c](https://github.com/foldrun-io/foldrun-cli/commit/66e187c))
- fix(import): a manifestless zip with a deeper skill and a .env is refused before it is sent; core pinned exactly (Codex) ([255fe91](https://github.com/foldrun-io/foldrun-cli/commit/255fe91))
- fix(import): skill import — Codex round 39 ([08fcc3c](https://github.com/foldrun-io/foldrun-cli/commit/08fcc3c))
- fix(import): skill import — Codex round 38 ([97c53c0](https://github.com/foldrun-io/foldrun-cli/commit/97c53c0))
- fix(import): skill import — Codex round 37 ([b7e39f2](https://github.com/foldrun-io/foldrun-cli/commit/b7e39f2))
- fix(import): skill import — Codex round 36 ([c62a4ba](https://github.com/foldrun-io/foldrun-cli/commit/c62a4ba))
- fix(import): skill import — Codex round 35 ([60a80f1](https://github.com/foldrun-io/foldrun-cli/commit/60a80f1))
- fix(import): skill import — Codex round 34 ([60ce6fe](https://github.com/foldrun-io/foldrun-cli/commit/60ce6fe))
- fix(import): skill import — Codex round 33 ([7a9f997](https://github.com/foldrun-io/foldrun-cli/commit/7a9f997))
- fix(import): skill import — Codex round 32 ([4a0dadb](https://github.com/foldrun-io/foldrun-cli/commit/4a0dadb))
- fix(import): skill import — Codex round 31 ([0c38cf3](https://github.com/foldrun-io/foldrun-cli/commit/0c38cf3))
- fix(import): skill import — Codex round 30 ([20a53a5](https://github.com/foldrun-io/foldrun-cli/commit/20a53a5))
- fix(import): skill import — Codex round 29 ([e3b43f3](https://github.com/foldrun-io/foldrun-cli/commit/e3b43f3))
- fix(import): skill import — Codex round 28 ([2ce91e6](https://github.com/foldrun-io/foldrun-cli/commit/2ce91e6))
- test(code): the koder skill-import review carries its verdict ([315bb3d](https://github.com/foldrun-io/foldrun-cli/commit/315bb3d))
- fix(import): skill import — Codex round 27 ([57823d0](https://github.com/foldrun-io/foldrun-cli/commit/57823d0))
- fix(import): skill import — Codex round 26 ([21884f6](https://github.com/foldrun-io/foldrun-cli/commit/21884f6))
- fix(import): skill import — Codex round 25 ([f16896c](https://github.com/foldrun-io/foldrun-cli/commit/f16896c))
- fix(import): skill import — Codex round 24 ([e68f661](https://github.com/foldrun-io/foldrun-cli/commit/e68f661))
- fix(import): skill import — Codex round 23 ([2cb3c14](https://github.com/foldrun-io/foldrun-cli/commit/2cb3c14))
- fix(import): skill import — Codex round 22 ([61d14f1](https://github.com/foldrun-io/foldrun-cli/commit/61d14f1))
- fix(import): skill import — Codex round 21 ([602b7c2](https://github.com/foldrun-io/foldrun-cli/commit/602b7c2))
- fix(import): skill import — Codex round 20 ([f7d91e7](https://github.com/foldrun-io/foldrun-cli/commit/f7d91e7))
- fix(import): skill import — Codex round 19 ([10c6385](https://github.com/foldrun-io/foldrun-cli/commit/10c6385))
- fix(import): skill import — Codex round 18 ([ecf2a68](https://github.com/foldrun-io/foldrun-cli/commit/ecf2a68))
- fix(import): skill import — Codex round 17 ([51b3225](https://github.com/foldrun-io/foldrun-cli/commit/51b3225))
- fix(import): skill import — Codex round 16 ([3f122fa](https://github.com/foldrun-io/foldrun-cli/commit/3f122fa))
- fix(import): skill import — Codex round 15 ([1ac005a](https://github.com/foldrun-io/foldrun-cli/commit/1ac005a))
- fix(import): skill import — Codex round 14 ([fae62cb](https://github.com/foldrun-io/foldrun-cli/commit/fae62cb))
- fix(import): skill import — Codex round 13 ([ed65ac7](https://github.com/foldrun-io/foldrun-cli/commit/ed65ac7))
- fix(import): skill import — Codex round 12 ([e6258ea](https://github.com/foldrun-io/foldrun-cli/commit/e6258ea))
- fix(import): skill import — Codex round 11 ([6f39885](https://github.com/foldrun-io/foldrun-cli/commit/6f39885))
- fix(import): skill import — Codex round 10 ([d7dbb46](https://github.com/foldrun-io/foldrun-cli/commit/d7dbb46))
- fix(import): skill import — Codex round 9 ([2be1d0e](https://github.com/foldrun-io/foldrun-cli/commit/2be1d0e))
- fix(import): skill import — Codex round 8 ([6445f01](https://github.com/foldrun-io/foldrun-cli/commit/6445f01))
- fix(import): skill import — Codex round 7 ([9bb914b](https://github.com/foldrun-io/foldrun-cli/commit/9bb914b))
- fix(import): skill import — Codex round 6 ([20f0f5c](https://github.com/foldrun-io/foldrun-cli/commit/20f0f5c))
- fix(import): skill import — Codex round 5 ([27d610c](https://github.com/foldrun-io/foldrun-cli/commit/27d610c))
- fix(import): skill import — Codex round 4 ([160d4d8](https://github.com/foldrun-io/foldrun-cli/commit/160d4d8))
- fix(import): skill import — Codex round 3 ([06ba329](https://github.com/foldrun-io/foldrun-cli/commit/06ba329))
- fix(import): skill import — Codex round 2 ([570947c](https://github.com/foldrun-io/foldrun-cli/commit/570947c))
- fix(import): skill import — Codex round 1 ([37a3155](https://github.com/foldrun-io/foldrun-cli/commit/37a3155))
- feat(import): skills from a folder, a .skill, Claude Code or Codex — foldrun import and /setup skills import ([e7a7593](https://github.com/foldrun-io/foldrun-cli/commit/e7a7593))

### deps

- @foldrun/core 55.4.0 (skill import); one call per import route, as the dashboard's coverage scan reads them ([f9cb463](https://github.com/foldrun-io/foldrun-cli/commit/f9cb463))

### docs

- sync from foldrun-docs (deploy.before and skill import) ([6133220](https://github.com/foldrun-io/foldrun-cli/commit/6133220))
- sync from foldrun-docs (skill import answers, foldrun-ignore) ([3cfefcc](https://github.com/foldrun-io/foldrun-cli/commit/3cfefcc))
- sync from foldrun-docs (skill import) ([c5a8377](https://github.com/foldrun-io/foldrun-cli/commit/c5a8377))

## [59.2.2] — 2026-12-14

- fix(code): -p "\/name" sends a line that starts with /, as at the prompt (Codex) ([bc4d4d7](https://github.com/foldrun-io/foldrun-cli/commit/bc4d4d7))
- fix(code): the cloud file is taken at the turn's start, the reader preloaded before a script's lookup, the skill's name checked against its text; the pipe test is POSIX only (Codex) ([4f037c9](https://github.com/foldrun-io/foldrun-cli/commit/4f037c9))
- fix(code): the cloud copy of a slash file compared whole; a skill no one may start by name said so (Codex) ([76e9d73](https://github.com/foldrun-io/foldrun-cli/commit/76e9d73))
- fix(code): a skill's header is checked against the bytes sent, the cloud copy compared whole and only it kept; a model-only skill refused by name (Codex) ([7ca0130](https://github.com/foldrun-io/foldrun-cli/commit/7ca0130))
- fix(code): a slash text sent to the cloud is the packed file's; a skill changed between header and text is refused; a pipe never holds koder (Codex) ([9f6b994](https://github.com/foldrun-io/foldrun-cli/commit/9f6b994))
- fix(code): a slash file is read from the descriptor that was checked; a held folder lists nothing; the skill folder stays absolute (Codex) ([74f6d1e](https://github.com/foldrun-io/foldrun-cli/commit/74f6d1e))
- fix(code): the slash file is checked where readBody opens it, and as another name of foldrun's own files (Codex) ([314c65d](https://github.com/foldrun-io/foldrun-cli/commit/314c65d))
- fix(code): a /command or /skill file is not read where credentials live, before hooks see it; stdin keeps the words as written; a refused cloud -p turn says why, with no earlier run id (Codex) ([8af0678](https://github.com/foldrun-io/foldrun-cli/commit/8af0678))
- fix(code): -p skill — text outside the upload not sent, held reads hold its text, escaped last space kept (Codex) ([c510c65](https://github.com/foldrun-io/foldrun-cli/commit/c510c65))
- fix(code): -p "/<skill> …" starts the skill as the prompt does — arguments filled, disallowed-tools kept (FOL-799, found proving it on dev) ([477e790](https://github.com/foldrun-io/foldrun-cli/commit/477e790))

## [59.2.1] — 2026-12-14

- build(deps-dev): Bump @types/node ([25cef11](https://github.com/foldrun-io/foldrun-cli/commit/25cef11))

### docs

- sync tools.md (Claude Code skill fields not acted on here) ([3c35792](https://github.com/foldrun-io/foldrun-cli/commit/3c35792))

## [59.2.0] — 2026-12-14

- fix(code): bash_outside keeps to a skill's Bash limits; effort left as written (not known before the turn) (Codex) ([6b3420b](https://github.com/foldrun-io/foldrun-cli/commit/6b3420b))
- fix(code): server tools filtered before the prompt is written, waits on running cloud jobs allowed, effort filled (Codex) ([bb73aab](https://github.com/foldrun-io/foldrun-cli/commit/bb73aab))
- fix(code): no sub-agent or cloud job in a limited turn, raw argument text kept, skill folder left as written in the cloud (Codex) ([a5e2e58](https://github.com/foldrun-io/foldrun-cli/commit/a5e2e58))
- fix(code): no own-sandbox sub-agent in a limited turn, whole-server MCP limits on the offered list, cloud paths from the uploaded copy, cloud refusal before upload state, older core tolerated (Codex) ([715cb13](https://github.com/foldrun-io/foldrun-cli/commit/715cb13))
- feat(code): /<skill> fills its arguments as Claude Code does, and turns its disallowed-tools off for that turn (FOL-799) ([e034bbd](https://github.com/foldrun-io/foldrun-cli/commit/e034bbd))

### deps

- @foldrun/core 55.3.0 ([3f4349b](https://github.com/foldrun-io/foldrun-cli/commit/3f4349b))
- @foldrun/core 55.3.0 (skill arguments and limits) ([892fed8](https://github.com/foldrun-io/foldrun-cli/commit/892fed8))

### docs

- sync from foldrun-docs (skill arguments and limits) ([c01b1ff](https://github.com/foldrun-io/foldrun-cli/commit/c01b1ff))

## [59.1.0] — 2026-12-14

- test(code): core's job message says 'for this agent' since the step word went (core 55) ([110e096](https://github.com/foldrun-io/foldrun-cli/commit/110e096))
- fix(code): dispatch the freshly checked skill entry; no reader, no skill whose sidecar cannot be read (FOL-799, Codex) ([23a1f92](https://github.com/foldrun-io/foldrun-cli/commit/23a1f92))
- fix(code): reader loaded for a skill written mid-session, who may start a /skill checked at dispatch, bracket hints kept (FOL-799, Codex) ([cec57d6](https://github.com/foldrun-io/foldrun-cli/commit/cec57d6))
- fix(code): failed headers left out, one safe sidecar read through core, hint from YAML, reader preloaded by import() on every Node 22 (FOL-799, Codex) ([eabcb62](https://github.com/foldrun-io/foldrun-cli/commit/eabcb62))
- fix(code): skill reader loaded only when a folder has a skill, headers read as the runner reads them, /setup skills lists every skill with who starts it, Codex labels shown (FOL-799, Codex) ([5fcc008](https://github.com/foldrun-io/foldrun-cli/commit/5fcc008))
- fix(code): skill flags read as YAML, cloud brief and context count honour who may start a skill, unclosed header left out, sidecar not followed through a link (FOL-799, Codex) ([57571c2](https://github.com/foldrun-io/foldrun-cli/commit/57571c2))
- feat(code): koder honours who may start a skill (FOL-799) ([04e3850](https://github.com/foldrun-io/foldrun-cli/commit/04e3850))
- test(hook): the failing-hook fixtures get cold-start headroom; the loader test skips by the executable cli() starts ([48b2933](https://github.com/foldrun-io/foldrun-cli/commit/48b2933))
- fix(hook): hook test on deploy.before — a cut path list makes no prediction, odd lists keep the hook's error; the contract test keeps cold-start headroom, the loader test runs on Node ([637e061](https://github.com/foldrun-io/foldrun-cli/commit/637e061))
- test(hook): test each platform hook's scaffold as written, timeout: 1 ([221d28c](https://github.com/foldrun-io/foldrun-cli/commit/221d28c))
- docs(cli): escape the pipes in hook add's --on list so the table row stays one row ([9f7b1bd](https://github.com/foldrun-io/foldrun-cli/commit/9f7b1bd))
- fix(check): warn that notify.before on an agent is asked only for its own runs ([cb123a9](https://github.com/foldrun-io/foldrun-cli/commit/cb123a9))
- fix(hook): hook test says what a failing platform hook really does, per event ([3eaa0cb](https://github.com/foldrun-io/foldrun-cli/commit/3eaa0cb))
- fix(deploy): a deploy over the API prints what its deploy hooks said ([13c4124](https://github.com/foldrun-io/foldrun-cli/commit/13c4124))
- fix(deploy): a core that cannot load deployProject stops a deploy here, never deploys unguarded ([7c18728](https://github.com/foldrun-io/foldrun-cli/commit/7c18728))
- feat(deploy): a deploy here asks deploy.before/after (core deployProject) ([e169eac](https://github.com/foldrun-io/foldrun-cli/commit/e169eac))
- feat(hook): add and test the platform's hooks — approval, secret, network, notify, deploy ([69e2cca](https://github.com/foldrun-io/foldrun-cli/commit/69e2cca))

### deps

- @foldrun/core 55.2.0 ([c2247cf](https://github.com/foldrun-io/foldrun-cli/commit/c2247cf))
- @foldrun/core 55.2.0 (readSkillFront, readCodexSkillDir; FOL-799) ([2e8651e](https://github.com/foldrun-io/foldrun-cli/commit/2e8651e))

### docs

- sync from foldrun-docs (FOL-799 skill fields) ([4736890](https://github.com/foldrun-io/foldrun-cli/commit/4736890))
- sync hooks.md (notify.before on an agent, its own runs only) ([12f1939](https://github.com/foldrun-io/foldrun-cli/commit/12f1939))

## [59.0.1] — 2026-12-14

### deps

- @foldrun/core 55.1.0 ([1a02e54](https://github.com/foldrun-io/foldrun-cli/commit/1a02e54))

## [59.0.0] — 2026-12-14

### Breaking changes

- the CLI now runs on @foldrun/core 55.0.0, a new major. (c05b3c2)

### deps

- @foldrun/core 55.0.0 ([c05b3c2](https://github.com/foldrun-io/foldrun-cli/commit/c05b3c2))

### docs

- sync the bundled api.md and hooks.md from foldrun-docs main ([8fd33de](https://github.com/foldrun-io/foldrun-cli/commit/8fd33de))

## [58.0.0] — 2026-12-14

### Breaking changes

- `flow … --at <n>` takes a bare number as the place in the flow (as the flow page numbers it) and `agent#n` for an agent's nth line; a script that passed the old meaning of a number now names another line, or is refused when it is ambiguous (140ffd6). da4309b said so mid-line, where the release does not read it. (b39330f)

- fix(flow)!: mark da4309b's break for the release — a bare --at number is the place in the flow ([b39330f](https://github.com/foldrun-io/foldrun-cli/commit/b39330f))
- test(hooks): --on's refusal lists core's HOOK_EVENTS, read from core (54.0.0 added run.after, model.*, approval.* …) ([37a9179](https://github.com/foldrun-io/foldrun-cli/commit/37a9179))
- fix(flow): Codex review round 2 — a bare --at number that meant another line before is refused; an unchanged instruction is no edit; agent link --model keeps comments ([140ffd6](https://github.com/foldrun-io/foldrun-cli/commit/140ffd6))
- fix(flow): Codex review — flow set clears always land; agent#n in file order; labels past z suggested as agent#n; PatternEdit types ([367afed](https://github.com/foldrun-io/foldrun-cli/commit/367afed))
- feat(flow): flow set writes every rule the flow page writes; --at names lines as the page does; agent link --model ([da4309b](https://github.com/foldrun-io/foldrun-cli/commit/da4309b))
- feat(cli): history --library reads and restores a team library file's versions ([4f87df2](https://github.com/foldrun-io/foldrun-cli/commit/4f87df2))

### deps

- @foldrun/core 54.0.0 (five parts: hook load wording, modelWordProblem, declaredModel, flow rules) ([f31b696](https://github.com/foldrun-io/foldrun-cli/commit/f31b696))

### docs

- sync the bundled docs with the five-parts docs (no step, hooks, versions, flow page) ([8c9e2bc](https://github.com/foldrun-io/foldrun-cli/commit/8c9e2bc))

## [57.0.0] — 2026-12-13

### Breaking changes

- the old verbs and --step are gone, with no alias. (f22852f)
- `foldrun flow rm-step` is gone (it was never deprecated)
- `foldrun flow dup-step` is gone (it was never deprecated)
- `foldrun flow move-step` is gone (it was never deprecated)
- `foldrun flow copy-step` is gone (it was never deprecated)
- the `--step` flag is gone (it was never deprecated)

### New in the public API

- `foldrun flow rm`
- `foldrun flow dup`
- `foldrun flow move`
- `foldrun flow copy`

- feat(cli)!: no "step" — flow rm|dup|move|copy, --at <n|agent>, new hook event names; core 53 (#737) ([f22852f](https://github.com/foldrun-io/foldrun-cli/commit/f22852f))

## [56.1.1] — 2026-12-12

### deps

- @foldrun/core 51.2.0 ([e429666](https://github.com/foldrun-io/foldrun-cli/commit/e429666))

## [56.1.0] — 2026-12-12

- feat(flow show): mark a step whose hook may ask for approval (#734) ([87c37ae](https://github.com/foldrun-io/foldrun-cli/commit/87c37ae))

## [56.0.0] — 2026-12-12

### Breaking changes

- the CLI now runs on @foldrun/core 51.0.0, a new major. (aa4e818)

### deps

- @foldrun/core 51.1.0 ([e285825](https://github.com/foldrun-io/foldrun-cli/commit/e285825))
- @foldrun/core 51.0.0 ([aa4e818](https://github.com/foldrun-io/foldrun-cli/commit/aa4e818))

## [55.0.0] — 2026-12-11

### Breaking changes

- the CLI now runs on @foldrun/core 50.0.0, a new major. (cf02ba3)

- feat(approve): --gate decides a call a hook holds for a person (FOL-167) ([119efa8](https://github.com/foldrun-io/foldrun-cli/commit/119efa8))

### deps

- @foldrun/core 50.0.0 ([cf02ba3](https://github.com/foldrun-io/foldrun-cli/commit/cf02ba3))
- @foldrun/core 49.1.0 ([19bf95d](https://github.com/foldrun-io/foldrun-cli/commit/19bf95d))

### docs

- sync from foldrun-docs (FOL-791 step options, hook.md completions) ([c8403f8](https://github.com/foldrun-io/foldrun-cli/commit/c8403f8))

## [54.10.0] — 2026-12-11

- feat(connections): say when a flow's start hooks are broken ([103dc10](https://github.com/foldrun-io/foldrun-cli/commit/103dc10))
- feat(hook): start hooks — hook add --on start, hook test in the engine, check takes them anywhere ([61c752c](https://github.com/foldrun-io/foldrun-cli/commit/61c752c))

### deps

- @foldrun/core 49.0.0 (start hooks) ([189c317](https://github.com/foldrun-io/foldrun-cli/commit/189c317))

## [54.9.0] — 2026-12-11

### New in the public API

- `foldrun keys service ls`
- the `--service` flag

### keys service

- a project's service accounts from the terminal (#726) ([c226f5a](https://github.com/foldrun-io/foldrun-cli/commit/c226f5a))

## [54.8.1] — 2026-12-11

### docs

- sync bundled docs (#724) ([11fdf5e](https://github.com/foldrun-io/foldrun-cli/commit/11fdf5e))

## [54.8.0] — 2026-12-11

### New in the public API

- the `--remote` flag
- the `--secret` flag

- feat(connections): --in prints API endpoints and each project's flow endpoints (#723) ([dfcfb61](https://github.com/foldrun-io/foldrun-cli/commit/dfcfb61))
- feat(agent): agent link --remote adds or removes an outside A2A agent (#721) ([ae9e0d7](https://github.com/foldrun-io/foldrun-cli/commit/ae9e0d7))

### deps

- @foldrun/core 48.2.1 ([37ec7d7](https://github.com/foldrun-io/foldrun-cli/commit/37ec7d7))

## [54.7.0] — 2026-12-11

- fix(code): only the platform's wallet-only flag; no limit claimed for the wallet alone; a key session keeps its own plan field (Codex) ([4250f48](https://github.com/foldrun-io/foldrun-cli/commit/4250f48))
- fix(code): own team's shared project keeps the plan field; the wallet alone at its limit says so; plan limit wording (Codex) ([83bda1f](https://github.com/foldrun-io/foldrun-cli/commit/83bda1f))
- fix(code): no credits under another team's shared project; exempt shows none; pay as you go off said (Codex) ([10405a5](https://github.com/foldrun-io/foldrun-cli/commit/10405a5))
- fix(code): the box takes the wallet from the plan read itself (no ledger read, no ended plan's credit); pay as you go only when it would pay (Codex) ([989316f](https://github.com/foldrun-io/foldrun-cli/commit/989316f))
- fix(code): a wallet-only account sees its credits; no room said first; pay as you go said as such (Codex) ([f285601](https://github.com/foldrun-io/foldrun-cli/commit/f285601))
- feat(code): the session box shows credits left and the caps; billing hints say koder billing ([4883b96](https://github.com/foldrun-io/foldrun-cli/commit/4883b96))

### docs

- bundled copy synced ([2457f92](https://github.com/foldrun-io/foldrun-cli/commit/2457f92))

## [54.6.3] — 2026-12-10

### fix

- a 200 that is no answer still asks the next address (Codex review) ([ab85fc0](https://github.com/foldrun-io/foldrun-cli/commit/ab85fc0))

## [54.6.2] — 2026-12-10

### fix

- the status line keeps Claude Code on the Iran front when the front is silent and the main address answers ([3bf0095](https://github.com/foldrun-io/foldrun-cli/commit/3bf0095))

## [54.6.1] — 2026-12-10

### docs

- sync the bundled docs (cli.md) ([93bdbec](https://github.com/foldrun-io/foldrun-cli/commit/93bdbec))

## [54.6.0] — 2026-12-10

- feat(billing): billing and billing plans show the plan's weekly or monthly cap below its credit (FOL-776 slice 2) ([de3b40c](https://github.com/foldrun-io/foldrun-cli/commit/de3b40c))

## [54.5.1] — 2026-12-10

### fix

- stay on a listed front that answers from here, whatever fronts the API lists (Codex review: a caller abroad is sent none) ([a97c0ed](https://github.com/foldrun-io/foldrun-cli/commit/a97c0ed))
- hold to the front only when it answered itself (Codex review) ([b3e604b](https://github.com/foldrun-io/foldrun-cli/commit/b3e604b))
- a withdrawn front is still left; no stale restart notice (Codex review) ([8f43f44](https://github.com/foldrun-io/foldrun-cli/commit/8f43f44))
- the status line never moves Claude Code off the Iran front back to the main address ([30fd4dd](https://github.com/foldrun-io/foldrun-cli/commit/30fd4dd))

## [54.5.0] — 2026-12-10

### billing

- Codex round 5 — no nonzero amount shown as 0; tests free of the local credits rate ([cbdbd2a](https://github.com/foldrun-io/foldrun-cli/commit/cbdbd2a))
- Codex round 4 — one credits rate, tenths under ten, ledger rows in credits ([ce42e35](https://github.com/foldrun-io/foldrun-cli/commit/ce42e35))
- Codex round 3, and amounts in credits ([19e5ef5](https://github.com/foldrun-io/foldrun-cli/commit/19e5ef5))
- Codex round 2 on the Claude-only payer rule ([e64d95b](https://github.com/foldrun-io/foldrun-cli/commit/e64d95b))
- Codex review fixes on the Claude-only payer rule ([f9b718b](https://github.com/foldrun-io/foldrun-cli/commit/f9b718b))
- say which pot pays what, and always show how to top up beside the wallet ([169b57e](https://github.com/foldrun-io/foldrun-cli/commit/169b57e))

## [54.4.1] — 2026-12-10

### docs

- sync bundled docs (MCP setup on Connected apps; Outgoing webhooks) ([d9c5165](https://github.com/foldrun-io/foldrun-cli/commit/d9c5165))

## [54.4.0] — 2026-12-10

- fix(code): a session refused for a wallet-only model says the top-up command (Codex round 1) ([af34916](https://github.com/foldrun-io/foldrun-cli/commit/af34916))
- feat(billing): the hint for wallet_only_unfunded — a model paid from top-ups only ([c6db05f](https://github.com/foldrun-io/foldrun-cli/commit/c6db05f))

### deps

- @foldrun/core 48.2.0 ([05be7ed](https://github.com/foldrun-io/foldrun-cli/commit/05be7ed))

### docs

- sync the bundled docs ([6ec8f3d](https://github.com/foldrun-io/foldrun-cli/commit/6ec8f3d))
- sync the bundled docs (wallet-only models) ([ec70d4e](https://github.com/foldrun-io/foldrun-cli/commit/ec70d4e))

## [54.3.2] — 2026-12-10

### deps

- @foldrun/core 48.1.1 ([6cd0f30](https://github.com/foldrun-io/foldrun-cli/commit/6cd0f30))

## [54.3.1] — 2026-12-09

- fix(koder): installation identity through the quote-aware launcher parser, against the installation this copy runs as (after a handover too); announcements check foldrun's too (Codex r31) ([5493363](https://github.com/foldrun-io/foldrun-cli/commit/5493363))
- fix(koder): the status line chooses as before FOL-777; update hints check which installation a koder or foldrun is (npm's Windows shim resolved); a launcher only by its exec line (Codex r30) ([1fd041e](https://github.com/foldrun-io/foldrun-cli/commit/1fd041e))
- fix(koder): CloudAgent's people read no foldrun: session lines, sign-in, gateway key, update notice and spend line (FOL-777) ([0764ecf](https://github.com/foldrun-io/foldrun-cli/commit/0764ecf))

### deps

- @foldrun/core 48.1.0 ([7f30ff9](https://github.com/foldrun-io/foldrun-cli/commit/7f30ff9))

## [54.3.0] — 2026-12-09

### docs

- synced (/model refusals) ([a1be1d7](https://github.com/foldrun-io/foldrun-cli/commit/a1be1d7))
- synced (/model unsaid route) ([f8612ad](https://github.com/foldrun-io/foldrun-cli/commit/f8612ad))
- synced (/model saved row, provider blocks) ([3cb8bee](https://github.com/foldrun-io/foldrun-cli/commit/3cb8bee))
- synced (/model families) ([d87930e](https://github.com/foldrun-io/foldrun-cli/commit/d87930e))
- synced (/model, Codex r1 on docs) ([b2c365c](https://github.com/foldrun-io/foldrun-cli/commit/b2c365c))
- synced (/model rows say not usable here) ([e65276a](https://github.com/foldrun-io/foldrun-cli/commit/e65276a))
- synced (/model's list, foldrun-docs model-list) ([9da3397](https://github.com/foldrun-io/foldrun-cli/commit/9da3397))

### koder

- /model keeps the account's refusal when the platform sends no list, a withdrawn provider's reason on a local row, and a model turned off on its row off for a second opinion (Codex r47) ([b352fc4](https://github.com/foldrun-io/foldrun-cli/commit/b352fc4))
- /model second finds a pin's provider on its route; /model looks for a refused provider: block with no cloud provider and own keys off (Codex r46) ([3f561a4](https://github.com/foldrun-io/foldrun-cli/commit/3f561a4))
- /model second keeps a model turned off by name off, and finds the agent's provider from a family as /model's list does (Codex r45) ([4a28cb6](https://github.com/foldrun-io/foldrun-cli/commit/4a28cb6))
- /model keeps a model the platform turned off by name off on the login, and says the platform's refusal when there is no cloud provider (Codex r44) ([a2b2702](https://github.com/foldrun-io/foldrun-cli/commit/a2b2702))
- /model's search puts the model typed before a family whose note names it (Codex r43); docs synced ([f74ccf6](https://github.com/foldrun-io/foldrun-cli/commit/f74ccf6))
- /model second keeps Anthropic withdrawn on this computer too (Codex r42); docs synced ([cf8a0e3](https://github.com/foldrun-io/foldrun-cli/commit/cf8a0e3))
- /model keeps a subscription's Claude usable on this computer when Anthropic is withdrawn (the operator's credential is not), and a family row says the refusal choosing it meets (Codex r41); docs synced ([de2b4e0](https://github.com/foldrun-io/foldrun-cli/commit/de2b4e0))
- /model refuses a family on this computer when Anthropic is withdrawn (not a plan tier elsewhere), and suggests a qualified id only when it is usable (Codex r40); docs synced ([08662db](https://github.com/foldrun-io/foldrun-cli/commit/08662db))
- /model refuses a short pin only another provider lists on a known route, with its qualified id; Anthropic withdrawn is not lifted by a login or the operator's credential (Codex r39) ([773c171](https://github.com/foldrun-io/foldrun-cli/commit/773c171))
- /model refuses a bare full Claude id only another provider lists, with its qualified id; /model second keeps a row for the one set when the list lacks it (Codex r38) ([3b3eb2f](https://github.com/foldrun-io/foldrun-cli/commit/3b3eb2f))
- /model keeps the picker's checked answer when a later read of the inherited provider: block cannot tell (Codex r37) ([045712b](https://github.com/foldrun-io/foldrun-cli/commit/045712b))
- /model second takes the login pool only where own keys are off, and keeps None when nothing can replace the one set (Codex r36) ([88dcd18](https://github.com/foldrun-io/foldrun-cli/commit/88dcd18))
- /model second reads the API's availability where it is sent; a full Claude id is saved as the platform spells it (Codex r35) ([52b128f](https://github.com/foldrun-io/foldrun-cli/commit/52b128f))
- /model second needs the key on the operator's credential, and quotes a payer only where the key serves (Codex r34) ([36ebe33](https://github.com/foldrun-io/foldrun-cli/commit/36ebe33))
- /model second keeps the login's Claude (metered) and shows the API's payer only; a qualified name on a withdrawn route's provider is refused with no row (Codex r33) ([3e171e2](https://github.com/foldrun-io/foldrun-cli/commit/3e171e2))
- /model resolves a bare name another provider lists before the route's refusal; a second opinion keeps the key's payer and takes the account's refusal on the login's rows (Codex r32) ([0f883fc](https://github.com/foldrun-io/foldrun-cli/commit/0f883fc))
- /model reads one refusal for a name on every path (route, provider, account), and a second opinion counts the login's rows by their key (Codex r31); docs synced ([eb9c6eb](https://github.com/foldrun-io/foldrun-cli/commit/eb9c6eb))
- /model reads an install that is not foldrun's own from the platform's words, refuses a qualified Anthropic name on refused keys with no list, and keeps a listed row's own reason when chosen (Codex r30); docs synced ([5a5b8d5](https://github.com/foldrun-io/foldrun-cli/commit/5a5b8d5))
- /model refuses the operator's Claude with the account on foldrun's own platform, and a name on another provider with an empty list (Codex r29); docs synced ([bd4d202](https://github.com/foldrun-io/foldrun-cli/commit/bd4d202))
- /model counts every call from this computer as on foldrun's keys but a login or operator credential with own keys off, and says a route's refusal on a saved bare name (Codex r28); docs synced ([e702c84](https://github.com/foldrun-io/foldrun-cli/commit/e702c84))
- /model keeps the operator's credential off foldrun's refusal, and Enter on a saved name checks only its route's refusal (Codex r27); docs synced ([91fae52](https://github.com/foldrun-io/foldrun-cli/commit/91fae52))
- /model treats the operator's credential as the login from this computer, and refuses a refused account's family whose tier is another provider's (Codex r26); docs synced ([eef0e9d](https://github.com/foldrun-io/foldrun-cli/commit/eef0e9d))
- /model on this computer checks pins and plan families on Anthropic's effective row, keeps claude-opus-5-5 on the route as opus-5.5, and puts the way out first when the list fails (Codex r25); docs synced ([9fe7569](https://github.com/foldrun-io/foldrun-cli/commit/9fe7569))
- /model takes the login on this computer only where own keys are off, treats claude-opus-5-5 with no provider as a pin on the route, and says a family's route refusal first (Codex r24); docs synced ([88dfeca](https://github.com/foldrun-io/foldrun-cli/commit/88dfeca))
- Enter on a saved pin or family checks a refused route even when it has a row (Codex r23); docs synced ([60d69fc](https://github.com/foldrun-io/foldrun-cli/commit/60d69fc))
- /model keeps Claude usable on a subscription on this computer whatever api.available says, and a bare pin on a refused route is refused whatever its row (Codex r22); docs synced ([79b3d64](https://github.com/foldrun-io/foldrun-cli/commit/79b3d64))
- /model reads a plan's tier on another provider on this computer, and Enter on a saved pin or family checks only a known refusal (Codex r21); docs synced ([bc47c44](https://github.com/foldrun-io/foldrun-cli/commit/bc47c44))
- /model refuses a family on this computer when the whole account is refused, and says an unreadable inherited provider: block on the typed path (Codex r20); docs synced ([2bab173](https://github.com/foldrun-io/foldrun-cli/commit/2bab173))
- /model refuses a pin on a refused route with no row, says it on the saved pin's row, keeps a blocked row's provider reason (Codex r19); docs synced ([15a64d4](https://github.com/foldrun-io/foldrun-cli/commit/15a64d4))
- /model follows the platform's routes: only a subscription keeps Claude off refused keys, a withdrawn account provider refuses families and pins, the project's empty provider: masks the account's, the save check starts from the list (Codex r18) ([5d40aab](https://github.com/foldrun-io/foldrun-cli/commit/5d40aab))
- /model refuses Anthropic's models when Anthropic is the account's cloud supply, and says a refused route on a family row and on Enter on a saved family (Codex r17) ([ac1e1c9](https://github.com/foldrun-io/foldrun-cli/commit/ac1e1c9))
- /model puts the account's refusal on the platform's keys only (not Anthropic's, which a login may serve), on a family on that route, and on a saved pin when Enter is pressed (Codex r16) ([21fcf23](https://github.com/foldrun-io/foldrun-cli/commit/21fcf23))
- /model refuses a pin when the account is refused, reads a qualified tier once, an empty provider: as none (Codex r15) ([da496ab](https://github.com/foldrun-io/foldrun-cli/commit/da496ab))
- /model reads the source endpoint's 400 file not found as a missing AGENTS.md; Enter on a saved family here is the gateway's, as typed (Codex r14) ([01532f3](https://github.com/foldrun-io/foldrun-cli/commit/01532f3))
- /model here takes availability and payer from the platform's api fields only; Enter on the saved model checks the row the list showed (Codex r13) ([2f9e785](https://github.com/foldrun-io/foldrun-cli/commit/2f9e785))
- /model keeps a subscriber's Claude usable on its login here, checks Enter on the saved model, says an own block refused when typed (Codex r12) ([4318ee6](https://github.com/foldrun-io/foldrun-cli/commit/4318ee6))
- /model reads frontmatter as the runner does (a bare ---, past a BOM), leaves a subscriber's Claude on its login here too, a row's provider id when it has no title (Codex r11) ([031d4fd](https://github.com/foldrun-io/foldrun-cli/commit/031d4fd))
- /model reads the project's project.md when it has no AGENTS.md, frontmatter behind a BOM or ---yaml, and says no cloud provider for a family too (Codex r10) ([abca385](https://github.com/foldrun-io/foldrun-cli/commit/abca385))
- /model prices a partial long-prompt card without failing, keeps the own-key policy on any route, says no cloud provider for a family too (Codex r9) ([764e6cc](https://github.com/foldrun-io/foldrun-cli/commit/764e6cc))
- /model matches the platform's own id first, says an unknown route unchecked, a local family only what it runs (Codex r8) ([cdec6b0](https://github.com/foldrun-io/foldrun-cli/commit/cdec6b0))
- /model leaves a local family to the gateway, checks a pin on its route, keeps the own-key policy on the platform's key, says no payer when coverage is unsaid (Codex r7) ([4bf22f8](https://github.com/foldrun-io/foldrun-cli/commit/4bf22f8))
- /model reads a bare name's prefix as the runner does, checks an agent's own block on any own key, the second list prices only when sent and says who pays in the list's words (Codex r6) ([6a65473](https://github.com/foldrun-io/foldrun-cli/commit/6a65473))
- /model quotes a saved bare name only on its route, no cloud payer for a turn here, an unsaid route checks nothing, /resume searched as before (Codex r5) ([f806c4f](https://github.com/foldrun-io/foldrun-cli/commit/f806c4f))
- /model says own keys off, reads an unread agent file as cannot tell, keeps bare Claude ids on their route, leaves partial rows out (Codex r4) ([019b768](https://github.com/foldrun-io/foldrun-cli/commit/019b768))
- /model reads an answer of any shape without failing, quotes a pin only on its route, says no cloud provider as the account's default (Codex r3) ([70a8705](https://github.com/foldrun-io/foldrun-cli/commit/70a8705))
- /model resolves families as the runner does, applies the account's refusal, checks a family's known model, says an unreadable provider block apart, a pin's row with its model's price (Codex r2) ([0284b96](https://github.com/foldrun-io/foldrun-cli/commit/0284b96))
- /model's list says not usable on the row, the price on its own line, nothing runs here when so (Codex r1) ([ccda89c](https://github.com/foldrun-io/foldrun-cli/commit/ccda89c))
- /model lists every model foldrun has turned on, who pays and what blocks it ([2f4126a](https://github.com/foldrun-io/foldrun-cli/commit/2f4126a))

## [54.2.0] — 2026-12-09

### docs

- synced (runs: /theme in the shared session) ([553e374](https://github.com/foldrun-io/foldrun-cli/commit/553e374))
- synced (/theme in the shared session) ([34bd3f3](https://github.com/foldrun-io/foldrun-cli/commit/34bd3f3))
- synced (/theme during a turn) ([09b8eb3](https://github.com/foldrun-io/foldrun-cli/commit/09b8eb3))

### koder

- a list clears only the rows it drew: a terminal that clips on resize keeps the conversation above (Codex r22) ([05da435](https://github.com/foldrun-io/foldrun-cli/commit/05da435))
- a list clears the rows its last frame takes at the current width, so a pane narrowed while it is open leaves nothing behind (Codex r21) ([f051c2e](https://github.com/foldrun-io/foldrun-cli/commit/f051c2e))
- no /theme list on TERM=dumb, which cannot redraw it; the box sample painted by the live box's painter (Codex r20) ([608649c](https://github.com/foldrun-io/foldrun-cli/commit/608649c))
- one width for a list and its sample, the narrower of the screen's and COLUMNS; the box sample painted as the live box (Codex r19) ([ead0ed4](https://github.com/foldrun-io/foldrun-cli/commit/ead0ed4))
- /theme's sample laid out at one width, the narrower of the prompt's and the list's (Codex r18) ([74db4fa](https://github.com/foldrun-io/foldrun-cli/commit/74db4fa))
- /theme's sample shown only when it fits the narrower of the list's and its own width (Codex r17) ([b3f4469](https://github.com/foldrun-io/foldrun-cli/commit/b3f4469))
- lists keep their width as before (a pty reporting 0 columns: 80), so /resume's search line is cut as it was; the sample is cut to it ([dda2b65](https://github.com/foldrun-io/foldrun-cli/commit/dda2b65))
- no /theme sample on TERM=dumb, which cannot erase it; the test unsets FOLDRUN_NO_TICKER (Codex r16) ([234b4d8](https://github.com/foldrun-io/foldrun-cli/commit/234b4d8))
- /theme's box sample is laid out as the live box, with the last message; no ticker, no working line in the sample (Codex r15) ([e9a7377](https://github.com/foldrun-io/foldrun-cli/commit/e9a7377))
- TERM=dumb's no bell is for questions only; the box's fallback names the status line's own minimum width (Codex r14) ([a5e0749](https://github.com/foldrun-io/foldrun-cli/commit/a5e0749))
- Enter on the theme in use rechecks the saved theme; the box row's note with the status line off; the shared-window bell refusal tested on a terminal (Codex r13) ([727d264](https://github.com/foldrun-io/foldrun-cli/commit/727d264))
- /theme's sample wraps at the narrower of the transcript and the list's screen, never hidden (Codex r12) ([13bf998](https://github.com/foldrun-io/foldrun-cli/commit/13bf998))
- Enter on the band in use rechecks the saved band; the sample's message at the transcript's width; /status bell in a shared window refused at once (Codex r11) ([030f0ff](https://github.com/foldrun-io/foldrun-cli/commit/030f0ff))
- Enter on the accent in use compares colours, not spellings; the sound sample on TERM=dumb says no bell rings (Codex r10) ([c959cb5](https://github.com/foldrun-io/foldrun-cli/commit/c959cb5))
- one width for a list and its sample; Enter on the accent in use keeps it unless it is the one kept; a test waits for its frames (Codex r9) ([6cb4645](https://github.com/foldrun-io/foldrun-cli/commit/6cb4645))
- an empty KODER_ACCENT counts as set; /theme box says what a narrow terminal shows with the status line off (Codex r8) ([650ca1d](https://github.com/foldrun-io/foldrun-cli/commit/650ca1d))
- Enter saves an accent KODER_ACCENT alone holds; no job rows in the sample on TERM=dumb; test isolated (Codex r7) ([6885f23](https://github.com/foldrun-io/foldrun-cli/commit/6885f23))
- /theme jobs reaches the running turn at once; the sample uses the prompt's width and shows nothing under it on TERM=dumb (Codex r6) ([a88ee3d](https://github.com/foldrun-io/foldrun-cli/commit/a88ee3d))
- /theme's sample wraps the status line as it is drawn, and shows no band on TERM=dumb (Codex r5) ([502b1c3](https://github.com/foldrun-io/foldrun-cli/commit/502b1c3))
- /theme's job rows fit the screen with their indent; docs synced (Codex r4) ([df4d9ae](https://github.com/foldrun-io/foldrun-cli/commit/df4d9ae))
- /theme's sample draws the box, the status line and the job rows (Codex r3) ([3d996e3](https://github.com/foldrun-io/foldrun-cli/commit/3d996e3))
- /theme's sample says it as it will be; colour lists unnumbered (Codex r2) ([748c02c](https://github.com/foldrun-io/foldrun-cli/commit/748c02c))
- /theme's colour lists keep your own colour, end on Enter, fit short screens (Codex r1) ([1593eb4](https://github.com/foldrun-io/foldrun-cli/commit/1593eb4))
- /theme is how koder looks and sounds, previewed as you move ([88226b9](https://github.com/foldrun-io/foldrun-cli/commit/88226b9))

## [54.1.0] — 2026-12-09

### docs

- synced (/theme, foldrun-docs theme-command) ([593f5a0](https://github.com/foldrun-io/foldrun-cli/commit/593f5a0))

### koder

- the colours are /theme, not an option of /model ([4e3d25f](https://github.com/foldrun-io/foldrun-cli/commit/4e3d25f))

## [54.0.2] — 2026-12-09

### docs

- sync api.md — the 100 s wait cap from arrival, busy 503 with Retry-After, the run-start line, a 503 that names a run ([ee8d8bb](https://github.com/foldrun-io/foldrun-cli/commit/ee8d8bb))

## [54.0.1] — 2026-12-09

### docs

- synced from foldrun-docs 73a631c (placementWait, roomWait) ([393bee0](https://github.com/foldrun-io/foldrun-cli/commit/393bee0))

## [54.0.0] — 2026-12-09

### Breaking changes

- the CLI now runs on @foldrun/core 48.0.0, a new major. (418457d)

### deps

- @foldrun/core 48.0.0 ([418457d](https://github.com/foldrun-io/foldrun-cli/commit/418457d))

## [53.10.1] — 2026-12-09

### docs

- sync from foldrun-docs (snapshots read any tar; a run's costUsd and outcome) ([422a858](https://github.com/foldrun-io/foldrun-cli/commit/422a858))

## [53.10.0] — 2026-12-09

### account limits

- point at yours, the figure that holds the account (Codex r4) ([bda05a4](https://github.com/foldrun-io/foldrun-cli/commit/bda05a4))
- say the plan's figure, not an enforced ceiling (Codex r3) ([80606cf](https://github.com/foldrun-io/foldrun-cli/commit/80606cf))
- name only the compute figures that hold as ceilings (Codex r2) ([ac0e550](https://github.com/foldrun-io/foldrun-cli/commit/ac0e550))
- call compute a ceiling only while plan limits hold it (Codex r1) ([9db3e1e](https://github.com/foldrun-io/foldrun-cli/commit/9db3e1e))

### docs

- synced (plan compute at once on shared machines, foldrun-docs a3e9cc9) ([f383b87](https://github.com/foldrun-io/foldrun-cli/commit/f383b87))

### Plan compute at once

- a ceiling on shared machines, not machines set aside ([359f186](https://github.com/foldrun-io/foldrun-cli/commit/359f186))

## [53.9.3] — 2026-12-09

- fix(cli): a busy start is refused as not started, and Ctrl-C ends a busy wait at once (FOL-477 review) ([084aaf3](https://github.com/foldrun-io/foldrun-cli/commit/084aaf3))
- fix(cli): a busy door's error names the server's time and no longer claims a wait that did not happen (FOL-477 review) ([65073d8](https://github.com/foldrun-io/foldrun-cli/commit/65073d8))
- fix(cli): a busy door's Retry-After is waited as sent, and the retry test checks the body and the key (FOL-477 review) ([35c95d4](https://github.com/foldrun-io/foldrun-cli/commit/35c95d4))

## [53.9.2] — 2026-12-09

### docs

- sync docs_read and koder pages from foldrun-docs ([9d8e24e](https://github.com/foldrun-io/foldrun-cli/commit/9d8e24e))

## [53.9.1] — 2026-12-08

### deps

- @foldrun/core 47.6.2 ([d29382b](https://github.com/foldrun-io/foldrun-cli/commit/d29382b))

## [53.9.0] — 2026-12-08

- feat(koder): knows its own commands, changes its own colours, /model theme band ([67dd226](https://github.com/foldrun-io/foldrun-cli/commit/67dd226))

## [53.8.1] — 2026-12-08

### deps

- @foldrun/core 47.6.1 ([51e5feb](https://github.com/foldrun-io/foldrun-cli/commit/51e5feb))

## [53.8.0] — 2026-12-08

- fix(admission): the busy-door helper's doc sits on the helper it describes (FOL-477) ([ac67f7c](https://github.com/foldrun-io/foldrun-cli/commit/ac67f7c))
- feat(admission): the CLI and koder wait out a busy door and send the same request again (FOL-477) ([5e8575d](https://github.com/foldrun-io/foldrun-cli/commit/5e8575d))

## [53.7.0] — 2026-12-08

### New in the public API

- `foldrun signup waitlist`

- feat(cli): signup status shows places left; signup waitlist <email> (FOL-534) ([88d4645](https://github.com/foldrun-io/foldrun-cli/commit/88d4645))

## [53.6.1] — 2026-12-08

### docs

- sync the bundled docs (mobile number sign-in) (#671) ([f768167](https://github.com/foldrun-io/foldrun-cli/commit/f768167))

## [53.6.0] — 2026-12-08

### New in the public API

- `foldrun workspace repo`
- `foldrun team git`
- the `--branch` flag
- the `--existing` flag

- feat(cli): team git and workspace repo — a team's GitHub/GitLab connections, a project's linked repository (FOL-767 part B) (#669) ([3124f4b](https://github.com/foldrun-io/foldrun-cli/commit/3124f4b))

## [53.5.0] — 2026-12-08

- feat(me): foldrun me sign-ins lists your GitHub/GitLab sign-in links (#666) ([865ef50](https://github.com/foldrun-io/foldrun-cli/commit/865ef50))

### docs

- sync the passkey routes and sign-in from foldrun-docs (#668) ([ad917d3](https://github.com/foldrun-io/foldrun-cli/commit/ad917d3))

## [53.4.0] — 2026-12-08

- feat(sessions): who joined, and what is new since you last looked, in koder and sessions shared (FOL-688) (#665) ([a6e8e15](https://github.com/foldrun-io/foldrun-cli/commit/a6e8e15))
- feat(login): `foldrun login --with github|gitlab` — GitHub's or GitLab's device sign-in (FOL-539) (#663) ([6c01a35](https://github.com/foldrun-io/foldrun-cli/commit/6c01a35))

### deps

- @foldrun/core 47.6.0 ([da24899](https://github.com/foldrun-io/foldrun-cli/commit/da24899))

## [53.3.0] — 2026-12-08

### feat

- join another team's shared session with your own sign-in; /sessions shared lists every one you joined (FOL-689) (#661) ([3b562ca](https://github.com/foldrun-io/foldrun-cli/commit/3b562ca))

## [53.2.8] — 2026-12-07

### deps

- @foldrun/core 47.5.2 ([30c3792](https://github.com/foldrun-io/foldrun-cli/commit/30c3792))

## [53.2.7] — 2026-12-07

- build(deps): bump the actions group with 2 updates (#656) ([884aa8c](https://github.com/foldrun-io/foldrun-cli/commit/884aa8c))

### deps

- @foldrun/core 47.5.1 ([491d0cf](https://github.com/foldrun-io/foldrun-cli/commit/491d0cf))

## [53.2.6] — 2026-12-07

### docs

- sync from foldrun-docs (instructions:write, project instructions locked) (#657) ([cfeea7b](https://github.com/foldrun-io/foldrun-cli/commit/cfeea7b))

## [53.2.5] — 2026-12-07

### deps

- @foldrun/core 47.5.0 ([bcd9726](https://github.com/foldrun-io/foldrun-cli/commit/bcd9726))

### docs

- bundled pages synced with foldrun-docs (api, cli, team-and-access) (#654) ([f6170d4](https://github.com/foldrun-io/foldrun-cli/commit/f6170d4))

## [53.2.4] — 2026-12-07

### docs

- sync bundled docs (team-and-access.md, docs #172) ([b166ad2](https://github.com/foldrun-io/foldrun-cli/commit/b166ad2))

## [53.2.3] — 2026-12-06

### docs

- bundled api.md synced with foldrun-docs (#650) ([00a7c14](https://github.com/foldrun-io/foldrun-cli/commit/00a7c14))

## [53.2.2] — 2026-12-06

- fix(code): a turn that threw keeps its reason in the saved conversation (FOL-361) ([d4269ac](https://github.com/foldrun-io/foldrun-cli/commit/d4269ac))
- test(pty): a typed write that meets a killed child's closed input is not an uncaught EPIPE ([7567168](https://github.com/foldrun-io/foldrun-cli/commit/7567168))
- fix(release): the site package drops `overrides` before packing (npm 11 EBUNDLEOVERRIDE failed 53.1.0's koder files) ([1577c46](https://github.com/foldrun-io/foldrun-cli/commit/1577c46))
- test(cli-account): no ts-expect-error for guide.mjs, it has declarations ([f1be1b2](https://github.com/foldrun-io/foldrun-cli/commit/f1be1b2))
- fix(deploy): the account AGENTS.md is never replaced unasked; a folder holding only the CLI's block sends nothing (FOL-328) ([f84bbd4](https://github.com/foldrun-io/foldrun-cli/commit/f84bbd4))

### deps

- @foldrun/core 47.4.0 ([1ce65c3](https://github.com/foldrun-io/foldrun-cli/commit/1ce65c3))

### docs

- bundled koder.md synced with foldrun-docs ([7dbec56](https://github.com/foldrun-io/foldrun-cli/commit/7dbec56))
- bundled koder.md synced with foldrun-docs ([5736d82](https://github.com/foldrun-io/foldrun-cli/commit/5736d82))

### test

- decode the core URL as doctor does (fileURLToPath) (Codex) ([fda6893](https://github.com/foldrun-io/foldrun-cli/commit/fda6893))
- the CloudAgent surfaces test masks the core path doctor prints (CI's sibling …/foldrun-core failed dev-deploy) ([0ac3961](https://github.com/foldrun-io/foldrun-cli/commit/0ac3961))

## [53.2.1] — 2026-12-06

### deps

- @foldrun/core 47.2.0 ([56859d9](https://github.com/foldrun-io/foldrun-cli/commit/56859d9))

## [53.2.0] — 2026-12-06

- feat(koder): the session box — one wide box, always on the screen ([61e5ead](https://github.com/foldrun-io/foldrun-cli/commit/61e5ead))

### docs

- sync from foldrun-docs main (api.md) ([bb6af78](https://github.com/foldrun-io/foldrun-cli/commit/bb6af78))

## [53.1.0] — 2026-12-06

- fix(koder): Codex round 9 of slice D ([fa98221](https://github.com/foldrun-io/foldrun-cli/commit/fa98221))
- fix(koder): Codex round 8 of slice D ([844369a](https://github.com/foldrun-io/foldrun-cli/commit/844369a))
- fix(koder): Codex round 7 of slice D ([16bd7cc](https://github.com/foldrun-io/foldrun-cli/commit/16bd7cc))
- fix(koder): Codex round 6 of slice D: brand an allow-list of commands, not the rest ([1f675ae](https://github.com/foldrun-io/foldrun-cli/commit/1f675ae))
- fix(koder): Codex round 5 of slice D ([61a60d2](https://github.com/foldrun-io/foldrun-cli/commit/61a60d2))
- fix(koder): Codex round 4 of slice D ([defde90](https://github.com/foldrun-io/foldrun-cli/commit/defde90))
- fix(koder): Codex round 3 of slice D ([a402710](https://github.com/foldrun-io/foldrun-cli/commit/a402710))
- fix(koder): Codex round 2 of slice D ([0528547](https://github.com/foldrun-io/foldrun-cli/commit/0528547))
- fix(koder): Codex review of slice D ([3db1394](https://github.com/foldrun-io/foldrun-cli/commit/3db1394))
- feat(koder): CloudAgent in koder: its API, its words, its own installer and update (slice D) ([ced0707](https://github.com/foldrun-io/foldrun-cli/commit/ced0707))

### koder

- session messages and dropped-file lines go through the brand sweep (marks reached the prompt); module ceilings for brand-words ([e8e989e](https://github.com/foldrun-io/foldrun-cli/commit/e8e989e))
- the Windows site installer runs in a child scope, so irm | iex leaves the caller's error policy alone (Codex, site #3) ([c330494](https://github.com/foldrun-io/foldrun-cli/commit/c330494))
- Codex round 10 — npm.cmd in the Windows installer; /update names the real source and the site's installer ([05e0256](https://github.com/foldrun-io/foldrun-cli/commit/05e0256))

### test

- doctor's `foldrun code` fallback is on the allow-list (CI has no koder on PATH) ([a1cda35](https://github.com/foldrun-io/foldrun-cli/commit/a1cda35))

## [53.0.1] — 2026-12-06

### deps

- @foldrun/core 47.1.0 ([b8dc7df](https://github.com/foldrun-io/foldrun-cli/commit/b8dc7df))

## [53.0.0] — 2026-12-06

### Breaking changes

- the CLI now runs on @foldrun/core 47.0.0, a new major. (56dccfa)

### New in the public API

- `foldrun account connections`
- `foldrun workspace connections`
- the `--in` flag

- fix(cli): connections --in refuses a project not in the answer ([3e33cc7](https://github.com/foldrun-io/foldrun-cli/commit/3e33cc7))
- feat(cli): workspace connections and account connections (--in: the ways in) ([49a0e20](https://github.com/foldrun-io/foldrun-cli/commit/49a0e20))

### deps

- @foldrun/core 47.0.0 ([56dccfa](https://github.com/foldrun-io/foldrun-cli/commit/56dccfa))

### test

- run cli-connections in npm test ([438299e](https://github.com/foldrun-io/foldrun-cli/commit/438299e))

## [52.0.0] — 2026-12-06

### Breaking changes

- /model fast|default|max and model: fast|default|max in an (69365a6)

- fix(model): Codex r6 on the CLI slice — a quote inside a one-line flow value sends the block to the parser; no shortcut past it (FOL-753) ([c5b2e78](https://github.com/foldrun-io/foldrun-cli/commit/c5b2e78))
- fix(model): Codex r5 on the CLI slice — the parser-free read only for a wholly plain frontmatter block (FOL-753) ([02f381e](https://github.com/foldrun-io/foldrun-cli/commit/02f381e))
- fix(model): Codex r4 on the CLI slice — flow style, BOM, numbers and dates read as YAML does; the coder migration changes one line only (FOL-753) ([4c5e63f](https://github.com/foldrun-io/foldrun-cli/commit/4c5e63f))
- fix(model): Codex r3 on the CLI slice — the usual model: line without a parser, anything else as YAML reads it; a coder migration only when the file reads the same but for model: (FOL-753) ([5f54002](https://github.com/foldrun-io/foldrun-cli/commit/5f54002))
- feat(koder): ↑/↓ move between the lines of a message in the prompt (#634) ([ed43813](https://github.com/foldrun-io/foldrun-cli/commit/ed43813))
- fix(model): Codex r2 on the CLI slice — model: read as YAML reads it (plain line without a parser), pins looked up as their id, Enter on the ticked family writes nothing (FOL-753) ([05c3778](https://github.com/foldrun-io/foldrun-cli/commit/05c3778))
- fix(model): Codex r1 on the CLI slice — one retired-word check everywhere a model goes out, strict coder migration, pins checked as their id (FOL-753) ([30c8208](https://github.com/foldrun-io/foldrun-cli/commit/30c8208))
- feat(koder): idle compaction keeps its summary aside; back after the cache expired, you choose (#632) ([56ff7a8](https://github.com/foldrun-io/foldrun-cli/commit/56ff7a8))

### docs

- sync (FOL-753 docs #157, #158) ([02ebca6](https://github.com/foldrun-io/foldrun-cli/commit/02ebca6))
- sync (FOL-753 cli.md examples) ([a78e973](https://github.com/foldrun-io/foldrun-cli/commit/a78e973))

### model

- koder and the CLI name models by family — sonnet, opus, fable, haiku; fast/default/max refused (FOL-753) ([69365a6](https://github.com/foldrun-io/foldrun-cli/commit/69365a6))

## [51.8.0] — 2026-12-06

### New in the public API

- the `--ids` flag

- feat(koder): status line shows what each request cost, from the platform (#631) ([5bd496d](https://github.com/foldrun-io/foldrun-cli/commit/5bd496d))
- fix(code): status line prices a cloud run on several models, and calls another provider's price its list price ([70254fd](https://github.com/foldrun-io/foldrun-cli/commit/70254fd))
- feat(code): the status line stays under the input line during a turn, shows koder's cost, settings run mid-turn; cache five minutes ([90f7ea1](https://github.com/foldrun-io/foldrun-cli/commit/90f7ea1))

### deps

- @foldrun/core 45.3.0 ([9c65b32](https://github.com/foldrun-io/foldrun-cli/commit/9c65b32))

### koder status line

- cache share, koder cost vs Claude Code's prices, what runs now ([d59035d](https://github.com/foldrun-io/foldrun-cli/commit/d59035d))

## [51.7.1] — 2026-12-06

### docs

- sync — State on the team sidebar (foldrun-docs #148) ([e267236](https://github.com/foldrun-io/foldrun-cli/commit/e267236))

## [51.7.0] — 2026-12-05

- fix(code): a CR LF cut across two reads stays one Return, not Ctrl+J (Codex) ([138f395](https://github.com/foldrun-io/foldrun-cli/commit/138f395))
- fix(code): every new-line key in a read, the text after it kept on the new line; the bell when ask_person shows a choice list (Codex) ([cd06760](https://github.com/foldrun-io/foldrun-cli/commit/cd06760))
- fix(code): a new-line key's text goes through the prompt's UTF-8 decoder; one typing pause before a question's bell (Codex) ([30e14c2](https://github.com/foldrun-io/foldrun-cli/commit/30e14c2))
- fix(code): a new-line key joined with the text before it in one read; the bell on the questions that hold a turn through promptVisible (Codex) ([f2382cb](https://github.com/foldrun-io/foldrun-cli/commit/f2382cb))
- feat(code): Option+Enter starts a new line, the bell rings when a turn waits on you, a fresh start names the last conversation ([dfae8db](https://github.com/foldrun-io/foldrun-cli/commit/dfae8db))

### deps

- @foldrun/core 45.2.0 (FOL-740 failure classes, hooks editable) ([c157c93](https://github.com/foldrun-io/foldrun-cli/commit/c157c93))

## [51.6.1] — 2026-12-05

### docs

- bundle the docs change about a suspension or pause holding gateway keys ([edbde60](https://github.com/foldrun-io/foldrun-cli/commit/edbde60))

## [51.6.0] — 2026-12-05

- test(light): after-turn module ceiling 83 -> 84 for core's output spool (45.1.0) ([f72b3f9](https://github.com/foldrun-io/foldrun-cli/commit/f72b3f9))
- feat(koder): keep a long command's whole output for Read and Grep ([72a7d62](https://github.com/foldrun-io/foldrun-cli/commit/72a7d62))

## [51.5.0] — 2026-12-05

- feat(source): source new state <name> --template json|csv|txt|md makes a state file (FOL-739) ([0cab220](https://github.com/foldrun-io/foldrun-cli/commit/0cab220))

### docs

- sync bundled docs (FOL-739) ([d042660](https://github.com/foldrun-io/foldrun-cli/commit/d042660))

## [51.4.0] — 2026-12-05

- fix(koder): gitStdin removes the file's name before writing the patch (Codex) ([40874fd](https://github.com/foldrun-io/foldrun-cli/commit/40874fd))
- fix(koder): gitStdin falls back to the pipe when the temp folder cannot hold the patch; no fd leak on cleanup (Codex) ([b3b4325](https://github.com/foldrun-io/foldrun-cli/commit/b3b4325))
- fix(koder): git apply reads the patch from a file, not a pipe — spawnSync's input hung it about 1 call in 150 on macOS ([902b1cc](https://github.com/foldrun-io/foldrun-cli/commit/902b1cc))
- test(koder): two terminal tests read the order streaming draws ([370336c](https://github.com/foldrun-io/foldrun-cli/commit/370336c))
- fix(koder): streaming — the draft stays visible, one abort waiter per read, held table rows read in linear time ([a44ef5b](https://github.com/foldrun-io/foldrun-cli/commit/a44ef5b))
- feat(koder): replies stream on a terminal, line by line, as the model writes them ([79bdc6c](https://github.com/foldrun-io/foldrun-cli/commit/79bdc6c))

## [51.3.0] — 2026-12-05

- fix(koder): hooks — an env that clears PATH is refused outright (Codex r13) ([0303918](https://github.com/foldrun-io/foldrun-cli/commit/0303918))
- fix(koder): hooks — env -C refused; env that clears PATH needs a full path (Codex r12) ([94fdcad](https://github.com/foldrun-io/foldrun-cli/commit/94fdcad))
- fix(koder): hooks — blunt refusal for a quoted $( ), PATH= anywhere, wrapper options from a list (Codex r11) ([3b8d3d0](https://github.com/foldrun-io/foldrun-cli/commit/3b8d3d0))
- fix(koder): hooks — a # inside a word is no comment; PATH set behind a keyword or a wrapper is seen (Codex r10) ([8a16a2d](https://github.com/foldrun-io/foldrun-cli/commit/8a16a2d))
- fix(koder): hooks — comments, a nested shell after cd, PATH only where set; a Stop hook that throws sends nothing (Codex r9) ([ed38393](https://github.com/foldrun-io/foldrun-cli/commit/ed38393))
- fix(koder): hooks — refuse what the fingerprint cannot follow; Stop hooks judge an answer before it goes to other sessions (Codex r8) ([9be06b9](https://github.com/foldrun-io/foldrun-cli/commit/9be06b9))
- feat(koder): run the person's Claude Code hooks, each only with their yes ([883b915](https://github.com/foldrun-io/foldrun-cli/commit/883b915))
- fix(koder): the tool says which launch pauses and which ends jobs inside; parsePs tested on a fixture (Codex r9) ([8973d40](https://github.com/foldrun-io/foldrun-cli/commit/8973d40))
- fix(koder): the hold reads /bin/ps (never PATH) with a deadline; the tool says up front that jobs inside are held (Codex r8) ([0a6aa1b](https://github.com/foldrun-io/foldrun-cli/commit/0a6aa1b))
- fix(koder): the hold is verified before the command outside starts (Codex r7) ([503c976](https://github.com/foldrun-io/foldrun-cli/commit/503c976))
- fix(koder): what runs inside the sandbox is held still while a command the person let out runs ([a8f3e60](https://github.com/foldrun-io/foldrun-cli/commit/a8f3e60))
- fix(koder): a sandbox scratch file can be run outside it ($KODER_SANDBOX_TMP); the failure line shows the error, not Node's footer ([f12ef5c](https://github.com/foldrun-io/foldrun-cli/commit/f12ef5c))

### docs

- sync koder.md (hooks) ([575ffcc](https://github.com/foldrun-io/foldrun-cli/commit/575ffcc))
- sync the bundled docs (koder: jobs inside are paused while a command outside runs, docs #139) ([8fe5049](https://github.com/foldrun-io/foldrun-cli/commit/8fe5049))

## [51.2.1] — 2026-12-05

### docs

- sync the bundled docs with foldrun-docs #138 (worst-case compute price) ([16fc917](https://github.com/foldrun-io/foldrun-cli/commit/16fc917))

## [51.2.0] — 2026-12-05

### docs

- sync api.md (audit log lifetime) ([dd89a2a](https://github.com/foldrun-io/foldrun-cli/commit/dd89a2a))

### plan limits

- FOL-713 step 6 — foldrun customers tracked|add|forget; account limits shows end customers and retention ([3ad9f31](https://github.com/foldrun-io/foldrun-cli/commit/3ad9f31))

## [51.1.0] — 2026-12-05

- feat(koder): /queue send <n> puts a waiting message into the running turn (FOL-637) ([f923d77](https://github.com/foldrun-io/foldrun-cli/commit/f923d77))

## [51.0.0] — 2026-12-05

### Breaking changes

- the CLI now runs on @foldrun/core 45.0.0, a new major. (7e6e143)

### New in the public API

- `foldrun account limits`

- fix(koder): a local turn's stream-json shows its remarks, calls and sub-agents ([a5cdc75](https://github.com/foldrun-io/foldrun-cli/commit/a5cdc75))
- build(deps): bump node-forge from 1.4.3 to 1.4.4 (#467) ([b6328bf](https://github.com/foldrun-io/foldrun-cli/commit/b6328bf))
- perf(code): keep the sandbox's git answers in ~/.foldrun between sessions (FOL-619) (#597) ([b05da1d](https://github.com/foldrun-io/foldrun-cli/commit/b05da1d))
- perf(koder): a script's turn opens its sandbox at the start, beside the rest ([688c617](https://github.com/foldrun-io/foldrun-cli/commit/688c617))
- fix(koder): a script's turn never moves a sub-agent to the cloud for memory ([ae8ec88](https://github.com/foldrun-io/foldrun-cli/commit/ae8ec88))
- feat(koder): /sessions jobs shows what each job used so far ([3101b9c](https://github.com/foldrun-io/foldrun-cli/commit/3101b9c))
- fix(koder): -p in a new folder uses the account's only project, or names them all; a blank --to is refused ([840eb59](https://github.com/foldrun-io/foldrun-cli/commit/840eb59))
- fix(help): --to names report too (report <run-id> patch --to <project> works; koder.md shows it) ([a7c3b29](https://github.com/foldrun-io/foldrun-cli/commit/a7c3b29))
- test(light): after-turn module ceiling 82 -> 83 for the crash-report writer (#590) ([0a8bf47](https://github.com/foldrun-io/foldrun-cli/commit/0a8bf47))
- test(light): idle module ceiling 66 -> 67 for the crash-report writer (#590) ([d2e37f7](https://github.com/foldrun-io/foldrun-cli/commit/d2e37f7))
- feat(koder): feedback, bug reports and crash reports to the foldrun team ([ca1d325](https://github.com/foldrun-io/foldrun-cli/commit/ca1d325))
- perf(koder): the deploy guide is read on request, not sent with every call ([1ecd762](https://github.com/foldrun-io/foldrun-cli/commit/1ecd762))
- feat(koder): black and white by default; the accent is any colour the person picks ([9cc3f9d](https://github.com/foldrun-io/foldrun-cli/commit/9cc3f9d))
- feat(koder): place tags start in one column on every row ([d737d71](https://github.com/foldrun-io/foldrun-cli/commit/d737d71))
- fix(koder): a sub-agent moved to the cloud for memory goes only with the folder ([74ea14a](https://github.com/foldrun-io/foldrun-cli/commit/74ea14a))
- fix(koder): exit leaves even when the turn will not stop ([0f46ff3](https://github.com/foldrun-io/foldrun-cli/commit/0f46ff3))
- feat(koder): /sessions jobs lists the sub-agents, cloud jobs and commands running now, numbered; stop <n> stops one ([7d0de7c](https://github.com/foldrun-io/foldrun-cli/commit/7d0de7c))
- fix(account limits): an amount shows usedAmount, the exact value, beside the whole used ([f5fdfbf](https://github.com/foldrun-io/foldrun-cli/commit/f5fdfbf))
- fix(koder): exit typed while a turn runs stops it and leaves; where the session works shown on the right, coloured ([e0fbf8f](https://github.com/foldrun-io/foldrun-cli/commit/e0fbf8f))
- fix(koder): Codex — ↑ never takes back a message the model already had; the close question checks every place the window's record may be ([d8a27f4](https://github.com/foldrun-io/foldrun-cli/commit/d8a27f4))
- fix(koder): ↑ on an empty line takes back a message sent with Enter the agent has not read; terminal tests match today's words ([e5e9828](https://github.com/foldrun-io/foldrun-cli/commit/e5e9828))
- fix(doctor): a launcher script that runs foldrun's bin/koder.mjs is ours on macOS and Linux too ([c51e65d](https://github.com/foldrun-io/foldrun-cli/commit/c51e65d))
- fix(koder): Codex — the folder count stops at once past the limit and survives a folder that stops reading ([876bc7a](https://github.com/foldrun-io/foldrun-cli/commit/876bc7a))
- fix(koder): Codex — the folder count skips .git, stops at the limit inside a wide folder, and waits instead of spinning ([504413a](https://github.com/foldrun-io/foldrun-cli/commit/504413a))
- perf(koder): a folder too big for the sandbox's search is found without freezing (async count, 0.4 s for /Users/mine/foldrun) ([1d28ee8](https://github.com/foldrun-io/foldrun-cli/commit/1d28ee8))
- fix(koder): Codex round 8 — a sub-agent copy's MCP approval shows its own tool; the tool's words match the scheduler ([c4f0e8d](https://github.com/foldrun-io/foldrun-cli/commit/c4f0e8d))
- fix(koder): Codex round 7 — copies of one sub-agent keep their own MCP previews; the tool says several run at once ([c6e4a1d](https://github.com/foldrun-io/foldrun-cli/commit/c6e4a1d))
- fix(koder): Codex round 5 — with a detached job running, an overflow sub-agent is told to do the part here ([435a823](https://github.com/foldrun-io/foldrun-cli/commit/435a823))
- fix(koder): Codex round 4 — used turns leave a sub-agent's share at once; overflow waits out detached jobs too ([5494eaf](https://github.com/foldrun-io/foldrun-cli/commit/5494eaf))
- fix(koder): Codex round 3 — a failed sub-agent is charged once; overflow only with no result waiting ([0b4876e](https://github.com/foldrun-io/foldrun-cli/commit/0b4876e))
- fix(koder): Codex round 2 — a failed sub-agent keeps its turns spent, one waits for turns instead of being refused, overflow only alone ([01017c5](https://github.com/foldrun-io/foldrun-cli/commit/01017c5))
- fix(koder): Codex round 1 — sub-agents share the turn budget, overflow jobs one at a time, launcher paths with spaces ([46ab55f](https://github.com/foldrun-io/foldrun-cli/commit/46ab55f))
- fix(koder): sub-agents run side by side, a running command shows what it prints, doctor knows a Bun launcher ([8c841f5](https://github.com/foldrun-io/foldrun-cli/commit/8c841f5))
- fix(self-update): a Bun-run koder never hands over to, or restarts through, a copy without the Bun fixes ([e01e930](https://github.com/foldrun-io/foldrun-cli/commit/e01e930))
- fix(koder): a cloud job has an Agent row too, shown whatever /status jobs says ([abb96a7](https://github.com/foldrun-io/foldrun-cli/commit/abb96a7))
- perf(koder): the sandbox comes up when the session opens, not on the first message ([37dedc4](https://github.com/foldrun-io/foldrun-cli/commit/37dedc4))
- docs(koder): /queue edit, agent rows, the memory switch, the browser window shown and never closed unasked ([06462f7](https://github.com/foldrun-io/foldrun-cli/commit/06462f7))
- fix(koder): a folder too big for the sandbox is not walked again on every message ([201a2f5](https://github.com/foldrun-io/foldrun-cli/commit/201a2f5))
- feat(koder): edit queued messages, see the queue, a row for every running agent ([f636532](https://github.com/foldrun-io/foldrun-cli/commit/f636532))
- fix(koder): a closed terminal ends koder; a turn's platform reads run side by side ([d33bc99](https://github.com/foldrun-io/foldrun-cli/commit/d33bc99))
- feat(koder): hybrid mode sends sub-agents to the cloud when this computer's memory is full ([84e13ee](https://github.com/foldrun-io/foldrun-cli/commit/84e13ee))
- feat(koder): one web tool, here or cloud; the window shown by default and never closed without asking ([93e3cc1](https://github.com/foldrun-io/foldrun-cli/commit/93e3cc1))
- perf(koder): a new session reads the prompt cache instead of writing it again ([0b3234c](https://github.com/foldrun-io/foldrun-cli/commit/0b3234c))

### deps

- @foldrun/core 45.0.0 ([7e6e143](https://github.com/foldrun-io/foldrun-cli/commit/7e6e143))
- @foldrun/core 44.2.0 ([8c173cb](https://github.com/foldrun-io/foldrun-cli/commit/8c173cb))
- @foldrun/core 44.2.0 (sideBySide, onToolOutput, the sandbox search off the main thread); docs synced ([b18d06b](https://github.com/foldrun-io/foldrun-cli/commit/b18d06b))

### docs

- sync from foldrun-docs ([ddf5334](https://github.com/foldrun-io/foldrun-cli/commit/ddf5334))
- sync (disallowedTools) (#598) ([059a6ed](https://github.com/foldrun-io/foldrun-cli/commit/059a6ed))
- sync budgets-and-billing (plan limits slice 7, Codex r2) ([385d666](https://github.com/foldrun-io/foldrun-cli/commit/385d666))
- sync (/sessions jobs usage) ([da718d4](https://github.com/foldrun-io/foldrun-cli/commit/da718d4))
- sync from foldrun-docs main (plan limits 4, 5, 8 merged as docs #129) ([65cb809](https://github.com/foldrun-io/foldrun-cli/commit/65cb809))
- sync from foldrun-docs (plan limits slices 4, 5, 8; main's pending pages) ([e23f9f5](https://github.com/foldrun-io/foldrun-cli/commit/e23f9f5))
- sync (feedback, bug and crash reports; /v1/feedback) ([9748e8a](https://github.com/foldrun-io/foldrun-cli/commit/9748e8a))
- sync budgets-and-billing (plan limits slice 2, Codex round 1) ([3ac7394](https://github.com/foldrun-io/foldrun-cli/commit/3ac7394))
- sync budgets-and-billing from foldrun-docs (plan limits) ([b720002](https://github.com/foldrun-io/foldrun-cli/commit/b720002))

### feat

- foldrun account limits shows whether a plan includes Fable models (FOL-713 step 6, slice 7) ([75e0415](https://github.com/foldrun-io/foldrun-cli/commit/75e0415))
- foldrun account limits shows the storage a plan includes (FOL-713 step 6, slice 8) ([4c74f9a](https://github.com/foldrun-io/foldrun-cli/commit/4c74f9a))
- foldrun account limits and api version show the plan's API rate (FOL-713 step 6, slice 5) ([93e9857](https://github.com/foldrun-io/foldrun-cli/commit/93e9857))
- foldrun account limits shows how long one run may be active and the fast lane (FOL-713 step 6, slice 4) ([2fbbf3c](https://github.com/foldrun-io/foldrun-cli/commit/2fbbf3c))
- foldrun account limits shows compute at once and in one sandbox (FOL-713 step 6, slice 3) ([dc3f013](https://github.com/foldrun-io/foldrun-cli/commit/dc3f013))
- foldrun account limits shows runs, cloud koder sessions and browsers at once (FOL-713 step 6, slice 2) ([28de1a8](https://github.com/foldrun-io/foldrun-cli/commit/28de1a8))
- foldrun account limits — what the plan lets the account hold (FOL-713 step 6) ([8dd8ab0](https://github.com/foldrun-io/foldrun-cli/commit/8dd8ab0))

### fix

- dashboard locations after the sidebar doors and team In/Out (#583) ([2b459c0](https://github.com/foldrun-io/foldrun-cli/commit/2b459c0))
- report --to in its help; the 256-colour transcript test expects grey thinking (black and white by default, #587) ([2d8f608](https://github.com/foldrun-io/foldrun-cli/commit/2d8f608))
- plan limits after Codex code review round 1 (FOL-713 step 6) ([bde0245](https://github.com/foldrun-io/foldrun-cli/commit/bde0245))
- koder runs its whole suite on Bun as well as Node (Bun trial, local only) ([aedc988](https://github.com/foldrun-io/foldrun-cli/commit/aedc988))

### test

- the band mark in black and white; the accent tests run with npm test ([a302c58](https://github.com/foldrun-io/foldrun-cli/commit/a302c58))
- marginLines' speed is CPU time, not the clock (failed at 572 ms under load 50) ([b19e72e](https://github.com/foldrun-io/foldrun-cli/commit/b19e72e))
- KODER_RUNTIME runs the CLI under another runtime (Bun trial, local only) ([20143ae](https://github.com/foldrun-io/foldrun-cli/commit/20143ae))

## [50.2.0] — 2026-12-04

- feat(code): a cloud turn is the session's own; /sessions trust kept on the platform; koder reports outside (FOL-466) ([bd72985](https://github.com/foldrun-io/foldrun-cli/commit/bd72985))

### deps

- @foldrun/core 44.1.0 ([5f2ebab](https://github.com/foldrun-io/foldrun-cli/commit/5f2ebab))
- @foldrun/core 44.0.1 ([b728ecf](https://github.com/foldrun-io/foldrun-cli/commit/b728ecf))

### docs

- sync api-usage, billing and tools pages from foldrun-docs (FOL-520) ([20a9db9](https://github.com/foldrun-io/foldrun-cli/commit/20a9db9))

## [50.1.0] — 2026-12-04

- feat(usage): `foldrun usage rates` lists the platform tools, extract by page, scanned page and media minute (FOL-569) ([1e3f761](https://github.com/foldrun-io/foldrun-cli/commit/1e3f761))

## [50.0.0] — 2026-12-04

### Breaking changes

- the CLI now runs on @foldrun/core 44.0.0, a new major. (e7239cd)

### deps

- @foldrun/core 44.0.0 ([e7239cd](https://github.com/foldrun-io/foldrun-cli/commit/e7239cd))

## [49.2.0] — 2026-12-04

- feat(browse): ask the gateway for a kept-alive reply so a cloud browse can wait for a cold machine (FOL-719) ([18fa391](https://github.com/foldrun-io/foldrun-cli/commit/18fa391))
- test(cli): a turn's module ceiling 80 → 82 for koder's site module (CI counted 81) ([79de055](https://github.com/foldrun-io/foldrun-cli/commit/79de055))
- feat(cli): koder is the one program for foldrun and CloudAgent; foldrun a one-release shim ([2e1f569](https://github.com/foldrun-io/foldrun-cli/commit/2e1f569))

### docs

- sync api.md (GET /v1/me brand, CloudAgent teams) ([0ec8c29](https://github.com/foldrun-io/foldrun-cli/commit/0ec8c29))

## [49.1.0] — 2026-12-03

- fix(code): side-by-side report --apply checks exact state per file; repository identity at the last write (FOL-566) ([4680613](https://github.com/foldrun-io/foldrun-cli/commit/4680613))
- feat(code): cloud jobs name their own repository and take siblings side by side (FOL-566) ([06aa6f5](https://github.com/foldrun-io/foldrun-cli/commit/06aa6f5))

### deps

- @foldrun/core 43.1.0 ([1295bcb](https://github.com/foldrun-io/foldrun-cli/commit/1295bcb))

### docs

- sync security page (FOL-574) ([6d34415](https://github.com/foldrun-io/foldrun-cli/commit/6d34415))

## [49.0.0] — 2026-12-03

### Breaking changes

- the CLI now runs on @foldrun/core 43.0.0, a new major. (3c8dd4e)

### deps

- @foldrun/core 43.0.0 ([3c8dd4e](https://github.com/foldrun-io/foldrun-cli/commit/3c8dd4e))

### docs

- sync extract.md from foldrun-docs (FOL-570 zip limits) ([1878913](https://github.com/foldrun-io/foldrun-cli/commit/1878913))

## [48.2.0] — 2026-12-03

- feat(cli): foldrun report <run-id> live --follow (FOL-659) ([d791b17](https://github.com/foldrun-io/foldrun-cli/commit/d791b17))

## [48.1.5] — 2026-12-03

- fix(browser): one Chrome for every session on this computer (FOL-580) ([a2437c5](https://github.com/foldrun-io/foldrun-cli/commit/a2437c5))

## [48.1.4] — 2026-12-03

### docs

- sync runs.md from foldrun-docs (FOL-552) ([ed3fa09](https://github.com/foldrun-io/foldrun-cli/commit/ed3fa09))

## [48.1.3] — 2026-12-03

### deps

- @foldrun/core 42.1.0 ([5bb70b9](https://github.com/foldrun-io/foldrun-cli/commit/5bb70b9))

## [48.1.2] — 2026-12-03

- test(billing): the dashboard-parity plan requests carry from (FOL-713) ([bdd28be](https://github.com/foldrun-io/foldrun-cli/commit/bdd28be))
- fix(billing): a plan change sends the tier it was confirmed from (from, or "none"), so an operator's change in between is refused, never charged as an upgrade (FOL-713) ([c578543](https://github.com/foldrun-io/foldrun-cli/commit/c578543))

## [48.1.1] — 2026-12-03

### docs

- sync flows.md — model: [a, b] per attempt (FOL-661) ([afaefc0](https://github.com/foldrun-io/foldrun-cli/commit/afaefc0))

## [48.1.0] — 2026-12-03

- feat(agent run): --allowed-hosts, and every held start is checked held (FOL-703) ([e811c3d](https://github.com/foldrun-io/foldrun-cli/commit/e811c3d))

## [48.0.0] — 2026-12-03

### Breaking changes

- the CLI now runs on @foldrun/core 42.0.0, a new major. (03d83aa)

### deps

- @foldrun/core 42.0.0 ([03d83aa](https://github.com/foldrun-io/foldrun-cli/commit/03d83aa))

### docs

- sync api-usage (browse start wait, FOL-718) ([734e485](https://github.com/foldrun-io/foldrun-cli/commit/734e485))

## [47.2.0] — 2026-12-03

- refactor(report): step and run money through FOL-669's moneyAt, with { dp, tenths } (FOL-660) ([599ed30](https://github.com/foldrun-io/foldrun-cli/commit/599ed30))
- feat(report): run and step money in credits at the platform's rate (FOL-660) ([2ace8e3](https://github.com/foldrun-io/foldrun-cli/commit/2ace8e3))
- feat(report): each step's money, charged or estimated, its token price beside (FOL-658) ([06a1d7e](https://github.com/foldrun-io/foldrun-cli/commit/06a1d7e))

## [47.1.1] — 2026-12-03

### deps

- @foldrun/core 41.1.0 ([ee9d009](https://github.com/foldrun-io/foldrun-cli/commit/ee9d009))

## [47.1.0] — 2026-12-03

### New in the public API

- `foldrun keys create partner`
- the `--plan` flag

- test(code): free the busy slot after several polls, not after 300 ms (failed under load) ([68af715](https://github.com/foldrun-io/foldrun-cli/commit/68af715))
- feat(keys): one kind of gateway key; --login and --plan deprecated (owner, 2 Dec 2026) ([95c6365](https://github.com/foldrun-io/foldrun-cli/commit/95c6365))

### docs

- sync from foldrun-docs (gateway key reach, walletUsd on a plan) ([3cb4ccf](https://github.com/foldrun-io/foldrun-cli/commit/3cb4ccf))
- sync from foldrun-docs (walletUsd on a plan; a login key keeps its reach) ([495f5ab](https://github.com/foldrun-io/foldrun-cli/commit/495f5ab))
- sync from foldrun-docs ([1ee4648](https://github.com/foldrun-io/foldrun-cli/commit/1ee4648))
- sync from foldrun-docs (a login request's answer keeps its plan field) ([b3d4057](https://github.com/foldrun-io/foldrun-cli/commit/b3d4057))

## [47.0.0] — 2026-12-03

### Breaking changes

- the CLI now runs on @foldrun/core 41.0.0, a new major. (02b6556)

- fix(cli): invoke --budget asks the platform first; a terminal continue is checked against approvers (FOL-669, Codex r4) ([3352fef](https://github.com/foldrun-io/foldrun-cli/commit/3352fef))
- feat(cli): --budget on invoke and run, approve --raise at a budget gate (FOL-669) ([5019112](https://github.com/foldrun-io/foldrun-cli/commit/5019112))

### deps

- @foldrun/core 41.0.0 ([02b6556](https://github.com/foldrun-io/foldrun-cli/commit/02b6556))
- @foldrun/core 41.0.0 (FOL-669 run budget); doc typed any in assertPlatformHoldsBudget (tsc) ([307e4d6](https://github.com/foldrun-io/foldrun-cli/commit/307e4d6))

## [46.4.0] — 2026-12-03

### New in the public API

- the `--fixed-tools` flag
- the `--stream` flag

- feat(a2a): call/status --stream follow a task live; mcp --fixed-tools (FOL-684, FOL-225) (#537) ([08d98d7](https://github.com/foldrun-io/foldrun-cli/commit/08d98d7))

## [46.3.2] — 2026-12-03

- test(worker): stop waiting once the stand-in's own handle says it exited (Codex) ([1afb3ee](https://github.com/foldrun-io/foldrun-cli/commit/1afb3ee))
- test(worker): on failure kill the child by pid and start time, never a group by number (Codex) ([31ec0cc](https://github.com/foldrun-io/foldrun-cli/commit/31ec0cc))
- test(worker): first snapshot inside try, wait for two groups, signal only on failure and only what is still ours (Codex) ([31281f5](https://github.com/foldrun-io/foldrun-cli/commit/31281f5))
- test(worker): wait for the child instead of 400 ms, and always kill the stand-in — a failed check held the test file open for hours ([611424c](https://github.com/foldrun-io/foldrun-cli/commit/611424c))
- fix(run): a command-only flow still refuses an empty or bare --token; the watchdog test touches every 4 KiB page (FOL-708, Codex final review) ([0628f3e](https://github.com/foldrun-io/foldrun-cli/commit/0628f3e))
- fix(run): a command flow with an on-fail: rescuer keeps the models door; dispatch runs the flow it classified (FOL-708, Codex r1) ([f6e19fa](https://github.com/foldrun-io/foldrun-cli/commit/f6e19fa))
- fix(run): a flow of command steps only needs no model key or models door (FOL-708) ([df7545a](https://github.com/foldrun-io/foldrun-cli/commit/df7545a))

### docs

- sync from foldrun-docs main ([b72e664](https://github.com/foldrun-io/foldrun-cli/commit/b72e664))
- sync flows.md from foldrun-docs (FOL-708) ([e90f273](https://github.com/foldrun-io/foldrun-cli/commit/e90f273))
- sync from foldrun-docs (FOL-708 command-step docs, and docs main since the last sync) ([2b6867d](https://github.com/foldrun-io/foldrun-cli/commit/2b6867d))
- sync flows (FOL-708) ([e03d799](https://github.com/foldrun-io/foldrun-cli/commit/e03d799))

## [46.3.1] — 2026-12-03

### deps

- @foldrun/core 40.5.0 ([e918920](https://github.com/foldrun-io/foldrun-cli/commit/e918920))

## [46.3.0] — 2026-12-03

### New in the public API

- the `--ws` flag

- feat(cli): --ws follows a run over the run socket (FOL-687) (#533) ([b99f766](https://github.com/foldrun-io/foldrun-cli/commit/b99f766))
- feat(tool): gRPC tools — tool new --transport grpc, tool test --operation Service/Method (FOL-680) (#531) ([9e7bcdb](https://github.com/foldrun-io/foldrun-cli/commit/9e7bcdb))

### billing

- auto top-up off reads the saved rule first (the owner's check and the message), sends only {enabled:false} ([5e2aab9](https://github.com/foldrun-io/foldrun-cli/commit/5e2aab9))
- auto top-up off sends {enabled:false}; the platform keeps the saved rule under its lock ([5b3c109](https://github.com/foldrun-io/foldrun-cli/commit/5b3c109))
- auto top-up off keeps any saved refill ([b2ccdd8](https://github.com/foldrun-io/foldrun-cli/commit/b2ccdd8))
- help says the platform's least; the suggestion says how many days it covers ([21e3f5b](https://github.com/foldrun-io/foldrun-cli/commit/21e3f5b))
- top-up and auto top-up amounts are the platform's to bound ($5 by default, then any amount); docs/cli.md synced (FOL-713 step 4) ([c0dca32](https://github.com/foldrun-io/foldrun-cli/commit/c0dca32))

### deps

- @foldrun/core 40.4.0 ([d673f85](https://github.com/foldrun-io/foldrun-cli/commit/d673f85))
- @foldrun/core 40.3.0 ([07ec9de](https://github.com/foldrun-io/foldrun-cli/commit/07ec9de))
- @foldrun/core 40.2.1 ([28ff600](https://github.com/foldrun-io/foldrun-cli/commit/28ff600))

## [46.2.0] — 2026-12-03

### New in the public API

- the `--fresh` flag

- fix(guide): the FOL-698 sentence merged into main's paragraph; conflict markers out (Codex) ([d05eec7](https://github.com/foldrun-io/foldrun-cli/commit/d05eec7))
- docs(guide): steer questions to the step's ask:; sync agents/flows/checks (FOL-698) ([46db95f](https://github.com/foldrun-io/foldrun-cli/commit/46db95f))
- feat(cli): --fresh on run and invoke; check names an agent that cannot run a reuse: step (FOL-668) ([273bcba](https://github.com/foldrun-io/foldrun-cli/commit/273bcba))

### deps

- @foldrun/core 40.2.0 ([9b91107](https://github.com/foldrun-io/foldrun-cli/commit/9b91107))

### docs

- sync the bundled docs with foldrun-docs main (top-ups, pricing, Connected apps); not FOL-698's own change ([345cfb8](https://github.com/foldrun-io/foldrun-cli/commit/345cfb8))

## [46.1.2] — 2026-12-03

### docs

- sync budgets-and-billing (no run fee, no minimum charge, no busy-CPU charge) ([3364b88](https://github.com/foldrun-io/foldrun-cli/commit/3364b88))

## [46.1.1] — 2026-12-03

### deps

- @foldrun/core 40.1.1 ([7c84f68](https://github.com/foldrun-io/foldrun-cli/commit/7c84f68))

## [46.1.0] — 2026-12-03

### deps

- @foldrun/core 40.1.0 ([ad5f3fa](https://github.com/foldrun-io/foldrun-cli/commit/ad5f3fa))

### feat

- tool new --transport websocket, tool test --message (FOL-681) (#523) ([b3f492f](https://github.com/foldrun-io/foldrun-cli/commit/b3f492f))

## [46.0.0] — 2026-12-03

### Breaking changes

- the CLI now runs on @foldrun/core 40.0.0, a new major. (916a995)

### deps

- @foldrun/core 40.0.0 ([916a995](https://github.com/foldrun-io/foldrun-cli/commit/916a995))

## [45.2.0] — 2026-12-03

- feat(mcp): mcp connections shows REST API apps' scopes; mcp connections <id> inspects one (FOL-682) (#520) ([64b2577](https://github.com/foldrun-io/foldrun-cli/commit/64b2577))

## [45.1.1] — 2026-12-03

### deps

- @foldrun/core 39.1.0 ([fb59951](https://github.com/foldrun-io/foldrun-cli/commit/fb59951))

## [45.1.0] — 2026-12-02

### New in the public API

- the `--operation` flag

- feat(tool): GraphQL tools — tool new --transport graphql, tool test --operation (FOL-679) (#515) ([7ee8904](https://github.com/foldrun-io/foldrun-cli/commit/7ee8904))
- feat(invoke): --allowed-hosts holds a flow run to its own hosts (FOL-695) ([ea474a2](https://github.com/foldrun-io/foldrun-cli/commit/ea474a2))
- fix(code): the prompt-or-folder check loads code-args only for a word that could be a prompt, so a session stays under its module ceiling (FOL-691) ([0060a81](https://github.com/foldrun-io/foldrun-cli/commit/0060a81))
- feat(flow): flow show lists no model or team under a command step; docs synced (FOL-667) ([c25ae1b](https://github.com/foldrun-io/foldrun-cli/commit/c25ae1b))
- feat(flow): flow show prints a step's run: (FOL-667) ([3f63908](https://github.com/foldrun-io/foldrun-cli/commit/3f63908))
- feat(flow): flow add <flow> command --run "…" writes a command step (FOL-667) ([3d5ea53](https://github.com/foldrun-io/foldrun-cli/commit/3d5ea53))
- fix(koder): with no sandbox an absolute Glob is checked where core walks it and where it names; no agent tool when no sub-agent may start (FOL-616, Codex r4) ([3dabfe4](https://github.com/foldrun-io/foldrun-cli/commit/3dabfe4))
- fix(koder): with no sandbox a Glob's real walk root is checked, a Grep's text is not taken for a place, and a held folder's sub-agents are not read (FOL-616, Codex r3) ([9716eb1](https://github.com/foldrun-io/foldrun-cli/commit/9716eb1))
- fix(koder): with no sandbox each read's own target is checked against the credential places, a held folder sends no project text to the model, and an old refusal never skips a later turn's goal check (FOL-616, Codex r2) ([feb1c06](https://github.com/foldrun-io/foldrun-cli/commit/feb1c06))
- fix(koder): no sandbox also means no goal check, no folder cloud job or patch put in, no MCP start, no browser prep, only reading gateway tools (FOL-616, Codex r1) ([dcd153e](https://github.com/foldrun-io/foldrun-cli/commit/dcd153e))
- fix(koder): with no sandbox, an allowlist of tools goes on, checked before every allow path (FOL-616) ([054f89e](https://github.com/foldrun-io/foldrun-cli/commit/054f89e))
- fix(koder): a turn whose sandbox cannot start still answers (FOL-616) ([f3b0033](https://github.com/foldrun-io/foldrun-cli/commit/f3b0033))
- fix(code): the -p problem exit waits for its words to leave, as every exit does (FOL-691 on FOL-497) ([378fb40](https://github.com/foldrun-io/foldrun-cli/commit/378fb40))
- fix(code): where -p stood decides which word is the prompt; a folder before it stays the folder (FOL-691, Codex r1) ([db2ad86](https://github.com/foldrun-io/foldrun-cli/commit/db2ad86))
- fix(koder): -p with flags after it takes the brief as the prompt; a long or many-line prompt is never the folder (FOL-691) ([ca38d4c](https://github.com/foldrun-io/foldrun-cli/commit/ca38d4c))
- fix(cli): exitDrained's limit counts time with no progress, and an exit it cuts short is 1 (FOL-497, Codex r1) ([d2faa40](https://github.com/foldrun-io/foldrun-cli/commit/d2faa40))
- fix(cli): every exit waits for stdout and stderr to drain — a long answer on a pipe is whole (FOL-497) ([c82029c](https://github.com/foldrun-io/foldrun-cli/commit/c82029c))
- fix(usage): pod traffic branches on whether a direction was measured, not on rounded zeros ([98aaaf7](https://github.com/foldrun-io/foldrun-cli/commit/98aaaf7))
- fix(usage): pods with only pre-split sessions show the total, not 0 in and 0 out ([f85a4f0](https://github.com/foldrun-io/foldrun-cli/commit/f85a4f0))
- fix(usage): meters hide the deprecated network row and name pre-split GB ([58d5ceb](https://github.com/foldrun-io/foldrun-cli/commit/58d5ceb))
- feat(usage): usage meters and rates show traffic in and out ([9018109](https://github.com/foldrun-io/foldrun-cli/commit/9018109))

### deps

- @foldrun/core 38.1.0 ([9253e33](https://github.com/foldrun-io/foldrun-cli/commit/9253e33))

### docs

- sync from foldrun-docs main (FOL-695) ([efb4a9a](https://github.com/foldrun-io/foldrun-cli/commit/efb4a9a))
- sync flows (FOL-667) ([3d5b856](https://github.com/foldrun-io/foldrun-cli/commit/3d5b856))
- sync flows (FOL-667) ([52c882f](https://github.com/foldrun-io/foldrun-cli/commit/52c882f))
- sync flows (FOL-667) ([b714f96](https://github.com/foldrun-io/foldrun-cli/commit/b714f96))
- pods' bytes are measured, not charged ([01653ec](https://github.com/foldrun-io/foldrun-cli/commit/01653ec))

## [45.0.0] — 2026-12-02

### Breaking changes

- the CLI now runs on @foldrun/core 38.0.0, a new major. (e49bafa)

### New in the public API

- `foldrun webhooks subscriptions`
- the `--receiver` flag
- the `--enabled` flag
- the `--rotate-secret` flag
- the `--subscription` flag
- the `--asyncapi` flag

- feat(cli): foldrun webhooks subscriptions and api spec --asyncapi (FOL-683) (#513) ([8ba0839](https://github.com/foldrun-io/foldrun-cli/commit/8ba0839))
- fix(code): dropped copies live beside foldrun's state folder, so the agent may open the path a mid-turn message names (FOL-500, Codex) ([cc59974](https://github.com/foldrun-io/foldrun-cli/commit/cc59974))
- fix(code): a screenshot sent into a running turn reaches the agent as the kept copy; at the prompt the copy is taken when the message is checked (FOL-500) ([daf1d2f](https://github.com/foldrun-io/foldrun-cli/commit/daf1d2f))
- fix(code): a screenshot name with macOS's narrow no-break space before AM/PM is one path, copied when dropped and said when gone (FOL-500, Codex) ([47f8e14](https://github.com/foldrun-io/foldrun-cli/commit/47f8e14))
- fix(code): a gone file is said mid-turn too, never for an example in backquotes or a scheme-less link, a dangling link counts, every one is named (FOL-500, Codex) ([cddc079](https://github.com/foldrun-io/foldrun-cli/commit/cddc079))
- fix(code): a file the message names that is gone, with no copy kept when it was dropped, is said when the message is sent (FOL-500) ([f717fcb](https://github.com/foldrun-io/foldrun-cli/commit/f717fcb))

### deps

- @foldrun/core 38.0.0 ([e49bafa](https://github.com/foldrun-io/foldrun-cli/commit/e49bafa))
- @foldrun/core 37.8.1 ([b96e24d](https://github.com/foldrun-io/foldrun-cli/commit/b96e24d))
- @foldrun/core 37.8.0 ([ace8dad](https://github.com/foldrun-io/foldrun-cli/commit/ace8dad))

### docs

- sync from foldrun-docs main (FOL-500) ([73f0da6](https://github.com/foldrun-io/foldrun-cli/commit/73f0da6))

## [44.10.1] — 2026-12-02

- fix(code): no part is named for shell options, traps, parameter expansions, a word going on after a substitution, or a missing program named twice (FOL-426, Codex) ([1821c5a](https://github.com/foldrun-io/foldrun-cli/commit/1821c5a))
- fix(code): a failed command's part is named only when the shell's rules settle it; the status is the result's last line; all made plain (FOL-426, Codex) ([e9baa69](https://github.com/foldrun-io/foldrun-cli/commit/e9baa69))
- fix(code): a failed command shows its exit code and which part of a chain failed, on a line of its own, its last output plain under it (FOL-426) ([48f9397](https://github.com/foldrun-io/foldrun-cli/commit/48f9397))

### docs

- sync from foldrun-docs main (FOL-426) ([64af14b](https://github.com/foldrun-io/foldrun-cli/commit/64af14b))

## [44.10.0] — 2026-12-02

- fix(code): a message sent into the turn starts the steps count again once, not at every paused reply (FOL-600, Codex) ([536857e](https://github.com/foldrun-io/foldrun-cli/commit/536857e))
- fix(code): the steps limit treats a stop before its question opened as a stop, never asks in the idle summary, and counts afresh after Enter (FOL-600, Codex) ([71d1d5e](https://github.com/foldrun-io/foldrun-cli/commit/71d1d5e))
- fix(code): the steps limit is asked on the agent's reply, before the engine runs anything more (FOL-600, Codex) ([7747f97](https://github.com/foldrun-io/foldrun-cli/commit/7747f97))
- feat(code): a long run of tool steps pauses and asks — 25 in a row unless /permissions steps says otherwise; a script's turn stops there and its result says why; usage --calls marks max_tokens (FOL-600) ([b2baa21](https://github.com/foldrun-io/foldrun-cli/commit/b2baa21))
- fix(koder): the recap snapshot keeps the exchange /resume restored, and a saved session filed at start gets the same snapshot (FOL-576, Codex r3) ([190499f](https://github.com/foldrun-io/foldrun-cli/commit/190499f))
- fix(koder): the recap keeps the last exchange as the session had it, never cloud results as what you asked; a job approved while away shows (FOL-576, Codex r2) ([4c4157d](https://github.com/foldrun-io/foldrun-cli/commit/4c4157d))
- fix(koder): a message sent during a turn started from the queue goes after what was queued before it (FOL-390, Codex r2) ([b286c54](https://github.com/foldrun-io/foldrun-cli/commit/b286c54))
- fix(follow): the stream's Retry-After stands across a failed status read (FOL-579) ([2808625](https://github.com/foldrun-io/foldrun-cli/commit/2808625))
- fix(koder): messages the engine took stay separate when the turn stops; the queue's typing order stays in step (FOL-390) ([8278839](https://github.com/foldrun-io/foldrun-cli/commit/8278839))
- fix(koder): the recap reads each conversation's own jobs and goal, and shows after /resume find (FOL-576) ([1ee94ec](https://github.com/foldrun-io/foldrun-cli/commit/1ee94ec))
- fix(koder): a detached job of a script's turn is told to message back itself, not that its answer goes back (FOL-521, Codex r1) ([f9c939b](https://github.com/foldrun-io/foldrun-cli/commit/f9c939b))
- feat(koder): a recap when you come back to a conversation (FOL-576) ([c904c3f](https://github.com/foldrun-io/foldrun-cli/commit/c904c3f))
- fix(koder): messages typed during a turn stay separate and in order, never one line (FOL-390) ([05c5163](https://github.com/foldrun-io/foldrun-cli/commit/05c5163))
- fix(koder): the cloud follow honours every Retry-After, and tries the stream again between failed status reads (FOL-579) ([6e01e8f](https://github.com/foldrun-io/foldrun-cli/commit/6e01e8f))
- feat(koder): the agent knows its own session id, project and account — its return address (FOL-521) ([81d5610](https://github.com/foldrun-io/foldrun-cli/commit/81d5610))

### docs

- sync from foldrun-docs (self-hosting: without step isolation) ([09b255f](https://github.com/foldrun-io/foldrun-cli/commit/09b255f))

## [44.9.0] — 2026-12-02

- feat(setup): koder signs in to an MCP server with OAuth (FOL-696) (#494) ([d38b45e](https://github.com/foldrun-io/foldrun-cli/commit/d38b45e))

## [44.8.0] — 2026-12-02

- test(billing): synthetic plan-credit amounts in the fixtures (FOL-585, Codex) ([25a24f5](https://github.com/foldrun-io/foldrun-cli/commit/25a24f5))
- fix(billing): foldrun billing takes /v1/billing's plan credit and total over adding them up (FOL-585, Codex) ([866b527](https://github.com/foldrun-io/foldrun-cli/commit/866b527))
- feat(billing): foldrun billing shows the plan's credit as money (FOL-585) ([e353dd9](https://github.com/foldrun-io/foldrun-cli/commit/e353dd9))

### docs

- sync — plan credit in the wallet; bought credit never expires (FOL-585) ([13b7c7e](https://github.com/foldrun-io/foldrun-cli/commit/13b7c7e))

## [44.7.0] — 2026-12-02

### New in the public API

- the `--mcp` flag

- feat(connect): --mcp <url> connects an MCP server that signs in with OAuth (FOL-677) (#488) ([077a361](https://github.com/foldrun-io/foldrun-cli/commit/077a361))
- fix(report): Codex round 4 — a failed step's red line is its own reason, not an earlier try's error (FOL-657) ([71e47d6](https://github.com/foldrun-io/foldrun-cli/commit/71e47d6))
- fix(report): a lone failed try of another kind than the step is shown; docs synced (FOL-657) ([3b957d4](https://github.com/foldrun-io/foldrun-cli/commit/3b957d4))
- feat(report): why each failed step and try failed, by kind (FOL-657) ([fe1bf03](https://github.com/foldrun-io/foldrun-cli/commit/fe1bf03))

### deps

- @foldrun/core 37.6.0 ([c3cce1f](https://github.com/foldrun-io/foldrun-cli/commit/c3cce1f))
- @foldrun/core 37.5.0 ([7c2d518](https://github.com/foldrun-io/foldrun-cli/commit/7c2d518))
- @foldrun/core 37.4.0 ([7400120](https://github.com/foldrun-io/foldrun-cli/commit/7400120))

### docs

- sync the pages already merged on foldrun-docs main (agents, secrets) ([d635e73](https://github.com/foldrun-io/foldrun-cli/commit/d635e73))
- sync from foldrun-docs main (FOL-654) ([c1e8897](https://github.com/foldrun-io/foldrun-cli/commit/c1e8897))
- sync — a step's waits for an answer share one paid allowance (FOL-654) ([1a244a6](https://github.com/foldrun-io/foldrun-cli/commit/1a244a6))

## [44.6.0] — 2026-12-02

- fix(koder): every request of a shared command uses one pinned identity (FOL-690, Codex r5) ([bf21d57](https://github.com/foldrun-io/foldrun-cli/commit/bf21d57))
- fix(koder): the shared stream's token and identity come from one profile record (FOL-690, Codex r4) ([de089ee](https://github.com/foldrun-io/foldrun-cli/commit/de089ee))
- fix(koder): identity pinned in the shared stream itself; idle covers the open (FOL-690, Codex r3) ([628d8a4](https://github.com/foldrun-io/foldrun-cli/commit/628d8a4))
- fix(koder): the shared session's live tool lines in one grey, as koder's own (FOL-690, FOL-675) ([afc6cff](https://github.com/foldrun-io/foldrun-cli/commit/afc6cff))
- fix(koder): held and replayed refusals (FOL-690) ([1770a19](https://github.com/foldrun-io/foldrun-cli/commit/1770a19))
- fix(koder): only shared-safe commands run in a shared window; identity pinned (FOL-690, Codex r2) ([9c87eb4](https://github.com/foldrun-io/foldrun-cli/commit/9c87eb4))
- fix(koder): the shared session is the window's only destination (FOL-690, Codex r1) ([eb0dd34](https://github.com/foldrun-io/foldrun-cli/commit/eb0dd34))
- feat(koder): the shared session opens as the window's session and is followed live (FOL-690) ([acbf6c3](https://github.com/foldrun-io/foldrun-cli/commit/acbf6c3))

### deps

- @foldrun/core 37.3.0 ([ab11865](https://github.com/foldrun-io/foldrun-cli/commit/ab11865))

### docs

- sync from foldrun-docs after the rebase (FOL-690) ([7698fdc](https://github.com/foldrun-io/foldrun-cli/commit/7698fdc))
- sync api.md from foldrun-docs (FOL-690) ([f0c3fd6](https://github.com/foldrun-io/foldrun-cli/commit/f0c3fd6))
- sync api.md from foldrun-docs (FOL-690, Codex r4) ([45b318f](https://github.com/foldrun-io/foldrun-cli/commit/45b318f))

## [44.5.0] — 2026-12-02

- feat(koder): one accent for what is chosen or pressed; lists, /help, settings and messages in plain text and grey (FOL-675) ([5294326](https://github.com/foldrun-io/foldrun-cli/commit/5294326))
- feat(koder): a calmer screen — one grey for tool lines, the working row, the done line and the prompt; a question and a goal verdict said once (FOL-675) ([c5fb071](https://github.com/foldrun-io/foldrun-cli/commit/c5fb071))

### test

- the done line's new style (FOL-675) ([be326ae](https://github.com/foldrun-io/foldrun-cli/commit/be326ae))

## [44.4.1] — 2026-12-02

### deps

- @foldrun/core 37.2.0 ([77644e8](https://github.com/foldrun-io/foldrun-cli/commit/77644e8))

## [44.4.0] — 2026-12-02

- feat(code): one note says why a cloud sandbox start can take a minute (FOL-647) (#481) ([15f52db](https://github.com/foldrun-io/foldrun-cli/commit/15f52db))

## [44.3.5] — 2026-12-02

### deps

- @foldrun/core 37.1.1 ([2e94337](https://github.com/foldrun-io/foldrun-cli/commit/2e94337))

## [44.3.4] — 2026-12-01

### deps

- @foldrun/core 37.1.0 ([b74acdd](https://github.com/foldrun-io/foldrun-cli/commit/b74acdd))

## [44.3.3] — 2026-12-01

### docs

- sync — customer limits and diagnostics need every project (FOL-650) (#475) ([bc6366e](https://github.com/foldrun-io/foldrun-cli/commit/bc6366e))

## [44.3.2] — 2026-12-01

### deps

- @foldrun/core 37.0.1 ([4cf9f6a](https://github.com/foldrun-io/foldrun-cli/commit/4cf9f6a))

## [44.3.1] — 2026-12-01

- fix(code): koder's foldrun commands say the sandbox hid the sign-in, and run outside it (FOL-550) (#474) ([4a9c14a](https://github.com/foldrun-io/foldrun-cli/commit/4a9c14a))

## [44.3.0] — 2026-12-01

- feat(code): cloud_jobs detach: a detached job outlives the turn, stops on Ctrl-C or /exit, its result reaches the next turn (FOL-648) (#470) ([045cf84](https://github.com/foldrun-io/foldrun-cli/commit/045cf84))

## [44.2.0] — 2026-12-01

- feat(code): koder knows how to share the project and use its shared agent (FOL-550) (#464) ([e04a1df](https://github.com/foldrun-io/foldrun-cli/commit/e04a1df))
- feat(code): sweep kept cloud patches (14 days) and orphan worker copies at session start (#465) ([7f80633](https://github.com/foldrun-io/foldrun-cli/commit/7f80633))

### docs

- sync — customer spend needs every project (FOL-649) (#468) ([ded5254](https://github.com/foldrun-io/foldrun-cli/commit/ded5254))

### test

- run code-sweep in npm test, idle module ceiling 66 (#465 broke main CI) (#469) ([ebd19bb](https://github.com/foldrun-io/foldrun-cli/commit/ebd19bb))

## [44.1.1] — 2026-12-01

### ci

- security gate header synced from foldrun-infra (no CircleCI mention) ([669f593](https://github.com/foldrun-io/foldrun-cli/commit/669f593))

## [44.1.0] — 2026-12-01

### feat

- delivery hooks in hook add/test and check (#458) ([59c13ea](https://github.com/foldrun-io/foldrun-cli/commit/59c13ea))

## [44.0.0] — 2026-12-01

### Breaking changes

- the CLI now runs on @foldrun/core 37.0.0, a new major. (9232add)

### deps

- @foldrun/core 37.0.0 ([9232add](https://github.com/foldrun-io/foldrun-cli/commit/9232add))

## [43.1.0] — 2026-12-01

### New in the public API

- `foldrun sessions share`
- `foldrun sessions join`
- `foldrun sessions shared`

### feat

- foldrun sessions share | join | shared — the project's shared session (FOL-550) (#459) ([7bd62c3](https://github.com/foldrun-io/foldrun-cli/commit/7bd62c3))

## [43.0.0] — 2026-12-01

### Breaking changes

- the CLI now runs on @foldrun/core 36.0.0, a new major. (6498f39)

- fix(code): Ctrl-C stops a turn's cloud jobs again; hang tests pass on Node 22 ([dee7416](https://github.com/foldrun-io/foldrun-cli/commit/dee7416))
- fix(test): sync bundled docs; hooks test accepts on: delivery (main's dev build was red) ([3264f7e](https://github.com/foldrun-io/foldrun-cli/commit/3264f7e))
- feat(code): /sessions jobs lists cloud jobs; a late job's result reaches the next turn; a kept patch shows its path (FOL-642) (#457) ([94bbd6e](https://github.com/foldrun-io/foldrun-cli/commit/94bbd6e))
- feat(code): a cloud turn shows start progress and logs its phase timings (#456) ([462eced](https://github.com/foldrun-io/foldrun-cli/commit/462eced))
- feat(cli): foldrun usage members — spend per member (FOL-596) (#455) ([f334a19](https://github.com/foldrun-io/foldrun-cli/commit/f334a19))
- koder keeps a debug log (turns, requests, tools, stalls) (#448) ([2313263](https://github.com/foldrun-io/foldrun-cli/commit/2313263))

### deps

- @foldrun/core 36.0.0 ([6498f39](https://github.com/foldrun-io/foldrun-cli/commit/6498f39))

## [42.2.0] — 2026-12-01

- feat(code): place tags in one column, long summaries wrap; agents started and returned said in words (FOL-636) (#451) ([47afc3b](https://github.com/foldrun-io/foldrun-cli/commit/47afc3b))

## [42.1.0] — 2026-12-01

### New in the public API

- the `--ask` flag
- the `--settings` flag

- feat(code): sessions register their owner; koder talks to Claude Code and Codex sessions (FOL-461) (#447) ([740b3e7](https://github.com/foldrun-io/foldrun-cli/commit/740b3e7))

## [42.0.1] — 2026-12-01

### deps

- @foldrun/core 35.8.1 ([cec01be](https://github.com/foldrun-io/foldrun-cli/commit/cec01be))

## [42.0.0] — 2026-12-01

### Breaking changes

- foldrun_docs is no longer a koder tool; it needs a platform (5f3b498)

- feat(code)!: one docs tool — docs_read reads foldrun's own docs; foldrun_docs removed (FOL-628) (#431) (#431) ([5f3b498](https://github.com/foldrun-io/foldrun-cli/commit/5f3b498))

### deps

- @foldrun/core 35.8.0 ([530343d](https://github.com/foldrun-io/foldrun-cli/commit/530343d))

## [41.6.0] — 2026-12-01

- feat(code): koder shows code_run's command; offer test; docs synced (FOL-303) (#444) ([74eea1f](https://github.com/foldrun-io/foldrun-cli/commit/74eea1f))

## [41.5.1] — 2026-12-01

### deps

- @foldrun/core 35.7.0 ([59cad8b](https://github.com/foldrun-io/foldrun-cli/commit/59cad8b))

## [41.5.0] — 2026-12-01

- feat(code): /permissions commands, and the memory watchdog on Linux ([76119b6](https://github.com/foldrun-io/foldrun-cli/commit/76119b6))

### deps

- @foldrun/core 35.6.1 ([711e211](https://github.com/foldrun-io/foldrun-cli/commit/711e211))

### docs

- sync agents.md (a runaway command is stopped, not the step) ([a1d2965](https://github.com/foldrun-io/foldrun-cli/commit/a1d2965))

## [41.4.1] — 2026-12-01

- fix(code): a script turn's refusal says what was wrong, not --yes (FOL-634) (#437) ([855a4e3](https://github.com/foldrun-io/foldrun-cli/commit/855a4e3))

### deps

- cross-spawn 7.1.2 (GHSA-ghv9-86vm-4v8m, critical: command injection on Windows) (#439) ([5d02971](https://github.com/foldrun-io/foldrun-cli/commit/5d02971))

## [41.4.0] — 2026-12-01

- feat(code): one title per tool on every line, from core's table, with one quiet place tag (FOL-608) (#435) ([f8814e9](https://github.com/foldrun-io/foldrun-cli/commit/f8814e9))

## [41.3.3] — 2026-12-01

- test(connect): retry a run whose --port was taken by a fake server ([d39bba6](https://github.com/foldrun-io/foldrun-cli/commit/d39bba6))

## [41.3.2] — 2026-12-01

### deps

- @foldrun/core 35.6.0 ([bb7ddb8](https://github.com/foldrun-io/foldrun-cli/commit/bb7ddb8))

## [41.3.1] — 2026-12-01

- test(keys): a live key in the keys ls fixture expires in 2099, not on 1 Dec 2026 ([400fa2d](https://github.com/foldrun-io/foldrun-cli/commit/400fa2d))
- build(deps-dev): bump @types/node ([aa90ed5](https://github.com/foldrun-io/foldrun-cli/commit/aa90ed5))

### deps

- @foldrun/core 35.5.1 ([5e7eac1](https://github.com/foldrun-io/foldrun-cli/commit/5e7eac1))

## [41.3.0] — 2026-11-30

- feat(code): compaction everywhere — idle compaction and /compact in the cloud (#429) ([19ff7d4](https://github.com/foldrun-io/foldrun-cli/commit/19ff7d4))

### deps

- @foldrun/core 35.5.0 ([116f3d4](https://github.com/foldrun-io/foldrun-cli/commit/116f3d4))

### docs

- sync foldrun-docs — docs_read reads foldrun's own docs, free (FOL-628) ([281d373](https://github.com/foldrun-io/foldrun-cli/commit/281d373))

## [41.2.3] — 2026-11-30

### deps

- @foldrun/core 35.4.0 ([add4a5b](https://github.com/foldrun-io/foldrun-cli/commit/add4a5b))

## [41.2.2] — 2026-11-30

- fix(money): one dollar format, $1,234.56 and −$1.20, in every command and in koder ([6210129](https://github.com/foldrun-io/foldrun-cli/commit/6210129))

### docs

- sync budgets-and-billing (how the balance is shown, one dollar format) ([6fa3cbe](https://github.com/foldrun-io/foldrun-cli/commit/6fa3cbe))

## [41.2.1] — 2026-11-30

- test(pty): one helper decides whether a terminal is here; every pty test and a guard use it ([f7eb406](https://github.com/foldrun-io/foldrun-cli/commit/f7eb406))

## [41.2.0] — 2026-11-30

- feat(code): koder offers docs_read, the gateway's library docs (FOL-303) ([76eb372](https://github.com/foldrun-io/foldrun-cli/commit/76eb372))

### deps

- @foldrun/core 35.3.0 ([f1004a7](https://github.com/foldrun-io/foldrun-cli/commit/f1004a7))

### docs

- sync docs_read and POST /v1/docs (FOL-303) ([d9b2b15](https://github.com/foldrun-io/foldrun-cli/commit/d9b2b15))

## [41.1.1] — 2026-11-30

### deps

- @foldrun/core 35.2.0 — a command the sandbox refused says so (FOL-620) (#420) ([3bab68d](https://github.com/foldrun-io/foldrun-cli/commit/3bab68d))
- @foldrun/core 35.2.0 ([9212cf6](https://github.com/foldrun-io/foldrun-cli/commit/9212cf6))
- @foldrun/core 35.1.1 ([9b574b5](https://github.com/foldrun-io/foldrun-cli/commit/9b574b5))

## [41.1.0] — 2026-11-30

- feat(gallery): check knows the eight new gallery skills; help, guide and bundled docs list them (FOL-621) ([763f27c](https://github.com/foldrun-io/foldrun-cli/commit/763f27c))

## [41.0.0] — 2026-11-30

### Breaking changes

- the CLI now runs on @foldrun/core 35.0.0, a new major. (3aa55d5)

### deps

- @foldrun/core 35.1.0 — a folder of many repos no longer breaks the macOS sandbox (FOL-498) ([8118409](https://github.com/foldrun-io/foldrun-cli/commit/8118409))
- @foldrun/core 35.0.0 ([3aa55d5](https://github.com/foldrun-io/foldrun-cli/commit/3aa55d5))

## [40.2.0] — 2026-11-30

- feat(code): a model's longer prompt card in prices, estimates and the turn ceiling (FOL-604) ([4ac1691](https://github.com/foldrun-io/foldrun-cli/commit/4ac1691))

### deps

- @foldrun/core 34.1.0 ([e9cf11a](https://github.com/foldrun-io/foldrun-cli/commit/e9cf11a))

## [40.1.0] — 2026-11-30

- feat(code): Sandbox run, Unsandboxed run, Cloud run, each with a row that moves while it runs (FOL-606) ([0d787c2](https://github.com/foldrun-io/foldrun-cli/commit/0d787c2))

## [40.0.1] — 2026-11-30

### deps

- @foldrun/core 34.0.1 ([8cab474](https://github.com/foldrun-io/foldrun-cli/commit/8cab474))

### docs

- sync the bundled docs (api.md from foldrun-docs 65c5a07, FOL-603) ([bf521f7](https://github.com/foldrun-io/foldrun-cli/commit/bf521f7))

## [40.0.0] — 2026-11-30

### Breaking changes

- the CLI now runs on @foldrun/core 34.0.0, a new major. (7c27cf0)

### deps

- @foldrun/core 34.0.0 ([7c27cf0](https://github.com/foldrun-io/foldrun-cli/commit/7c27cf0))

## [39.9.0] — 2026-11-30

- feat(code): the working row counts model steps; a long turn ends with its steps, time and the model's stop reason (FOL-600) ([f72160c](https://github.com/foldrun-io/foldrun-cli/commit/f72160c))

## [39.8.0] — 2026-11-30

- fix(cli): --trace takes its word without being a boolean flag; sync bundled docs (FOL-581) ([6449572](https://github.com/foldrun-io/foldrun-cli/commit/6449572))
- feat(cli): usage --calls --trace on|off|forget, the opt-in tool-call trace (FOL-581) ([8fca1aa](https://github.com/foldrun-io/foldrun-cli/commit/8fca1aa))

### docs

- sync the trace docs (FOL-581) ([83aec31](https://github.com/foldrun-io/foldrun-cli/commit/83aec31))

## [39.7.0] — 2026-11-30

- feat(code): every tool line says where its call runs — sandbox, outside sandbox, foldrun cloud (FOL-583) (#405) ([f49c007](https://github.com/foldrun-io/foldrun-cli/commit/f49c007))

## [39.6.1] — 2026-11-30

### docs

- sync budgets-and-billing from foldrun-docs (FOL-588, FOL-589) ([34696bc](https://github.com/foldrun-io/foldrun-cli/commit/34696bc))

## [39.6.0] — 2026-11-30

- feat(browser): foldrun browser mcp also serves web_search and web_fetch from this computer, under the cloud's names ([7ec8159](https://github.com/foldrun-io/foldrun-cli/commit/7ec8159))

## [39.5.1] — 2026-11-29

- test(code): the pty tests skip with no controlling terminal, run in CI, and kill a stuck session after 85 s ([ef2c2c1](https://github.com/foldrun-io/foldrun-cli/commit/ef2c2c1))

## [39.5.0] — 2026-11-29

- feat(cli): foldrun usage --calls, how your model calls through foldrun went (FOL-581) ([8e9aba9](https://github.com/foldrun-io/foldrun-cli/commit/8e9aba9))

## [39.4.3] — 2026-11-29

- fix(code): the Starter plan is named "Starter", not "starter" (FOL-584) ([db6b8a1](https://github.com/foldrun-io/foldrun-cli/commit/db6b8a1))

## [39.4.2] — 2026-11-29

### deps

- @foldrun/core 33.6.0 ([a8ad34a](https://github.com/foldrun-io/foldrun-cli/commit/a8ad34a))

## [39.4.1] — 2026-11-29

- test(code): R7-3 takes 1s or 2s for a ~1.5 s quiet stream (CI flake on release 39.4.1) ([4361a81](https://github.com/foldrun-io/foldrun-cli/commit/4361a81))
- fix(code): a cloud start and a live watch ride out network failures (FOL-563) ([010b9fa](https://github.com/foldrun-io/foldrun-cli/commit/010b9fa))

## [39.4.0] — 2026-11-29

- fix(code): a link put in a file's place is left out of the snapshot even when it reuses the file's inode (FOL-573) ([0eabffa](https://github.com/foldrun-io/foldrun-cli/commit/0eabffa))
- feat(code): koder's transcript told apart at a glance — your message on a band, thinking in teal italics (FOL-568) ([edd21df](https://github.com/foldrun-io/foldrun-cli/commit/edd21df))

## [39.3.1] — 2026-11-29

- fix(billing): no old platform plan in the CLI (FOL-396) ([ba42425](https://github.com/foldrun-io/foldrun-cli/commit/ba42425))

### deps

- @foldrun/core 33.5.0 ([7445c04](https://github.com/foldrun-io/foldrun-cli/commit/7445c04))

### docs

- sync from foldrun-docs (FOL-396, FOL-564) ([a6db681](https://github.com/foldrun-io/foldrun-cli/commit/a6db681))

## [39.3.0] — 2026-11-29

- feat(code): koder offers foldrun_extract and shows it as Extract; disallowedTools read in every form (FOL-519) ([58c83f9](https://github.com/foldrun-io/foldrun-cli/commit/58c83f9))
- fix(code): a cloud job koder loses sight of is never marked lost or stopped (FOL-564) ([36a7d26](https://github.com/foldrun-io/foldrun-cli/commit/36a7d26))

## [39.2.2] — 2026-11-29

- fix(code): a replaced version is kept only while something runs on it — koder's own-folder index finishes again (FOL-542) ([ccd02e0](https://github.com/foldrun-io/foldrun-cli/commit/ccd02e0))

## [39.2.1] — 2026-11-29

- fix(code): Read and Grep check foldrun's own files by the file core opened, not a path looked at before (FOL-504) ([d4ae6c0](https://github.com/foldrun-io/foldrun-cli/commit/d4ae6c0))

## [39.2.0] — 2026-11-29

### deps

- @foldrun/core 33.2.1 ([2ea90a6](https://github.com/foldrun-io/foldrun-cli/commit/2ea90a6))

### feat

- talk, cloud browse and find call /v1/transcribe, /v1/browse, /v1/account/search (FOL-518) ([c66f2b2](https://github.com/foldrun-io/foldrun-cli/commit/c66f2b2))

## [39.1.2] — 2026-11-29

### deps

- @foldrun/core 33.2.0 ([22c1488](https://github.com/foldrun-io/foldrun-cli/commit/22c1488))

## [39.1.1] — 2026-11-29

- fix(code): koder's own folders stay out of reach at the edges — sandbox off, hard links, cloud patches, --continue (FOL-491) ([328f524](https://github.com/foldrun-io/foldrun-cli/commit/328f524))

## [39.1.0] — 2026-11-29

### New in the public API

- the `--request` flag

- feat(code): a cloud start whose answer is lost never starts a second run (FOL-482) ([a9b1020](https://github.com/foldrun-io/foldrun-cli/commit/a9b1020))

### test

- FOL-482 sub-agent test uses the hooks shape main has now (typecheck) ([a7ee92f](https://github.com/foldrun-io/foldrun-cli/commit/a7ee92f))

## [39.0.4] — 2026-11-29

- fix(code): what is typed during a turn wraps and is kept; /resume finds; one ticker (FOL-494, FOL-499) ([fd6ec54](https://github.com/foldrun-io/foldrun-cli/commit/fd6ec54))

## [39.0.3] — 2026-11-29

### docs

- sync budgets-and-billing (FOL-492) ([202c5f6](https://github.com/foldrun-io/foldrun-cli/commit/202c5f6))

## [39.0.2] — 2026-11-29

### deps

- @foldrun/core 33.0.1 ([52364ae](https://github.com/foldrun-io/foldrun-cli/commit/52364ae))

## [39.0.1] — 2026-11-29

- fix(code): a script's turn on this computer reads waiting messages with --include-messages (FOL-495) ([f97cd47](https://github.com/foldrun-io/foldrun-cli/commit/f97cd47))

## [39.0.0] — 2026-11-29

### Breaking changes

- a computer key kept from an earlier CLI is no longer (567dac3)

- feat(code)!: koder calls models only through your foldrun login (FOL-375) ([567dac3](https://github.com/foldrun-io/foldrun-cli/commit/567dac3))
- feat(sessions): --take --wait waits for an answer; the skill names the MCP tools (FOL-495) ([6854800](https://github.com/foldrun-io/foldrun-cli/commit/6854800))

## [38.1.0] — 2026-11-29

### New in the public API

- the `--take` flag
- the `--home` flag

- feat(sessions): any coding agent talks to koder sessions — a skill for each, an inbox it can take from (FOL-495) ([257fa6c](https://github.com/foldrun-io/foldrun-cli/commit/257fa6c))

## [38.0.0] — 2026-11-29

### Breaking changes

- the CLI now runs on @foldrun/core 33.0.0, a new major. (2ccaa1b)

### deps

- @foldrun/core 33.0.0 ([2ccaa1b](https://github.com/foldrun-io/foldrun-cli/commit/2ccaa1b))

## [37.0.5] — 2026-11-28

### docs

- sync api.md and runs.md from foldrun-docs (FOL-482 request ids) ([2662951](https://github.com/foldrun-io/foldrun-cli/commit/2662951))

## [37.0.4] — 2026-11-28

- fix(koder): started in the home folder it works in ~/koder; the agent never reaches foldrun's own folders ([ba6fdcf](https://github.com/foldrun-io/foldrun-cli/commit/ba6fdcf))

## [37.0.3] — 2026-11-28

- feat(doctor): name every local network fault with its fix (FOL-481) ([6e47c29](https://github.com/foldrun-io/foldrun-cli/commit/6e47c29))

### test

- run net-causes.test.ts in npm test (FOL-481) ([1bb96f6](https://github.com/foldrun-io/foldrun-cli/commit/1bb96f6))

## [37.0.2] — 2026-11-28

### deps

- @foldrun/core 32.2.0 ([07aee3f](https://github.com/foldrun-io/foldrun-cli/commit/07aee3f))

## [37.0.1] — 2026-11-28

### docs

- sync api-usage.md and cli.md from foldrun-docs (FOL-477's busy-at-the-door docs) ([7b91da1](https://github.com/foldrun-io/foldrun-cli/commit/7b91da1))

## [37.0.0] — 2026-11-28

### Breaking changes

- needs a platform from 29 Nov 2026 (one that mints a key (9e88761)

- feat(keys)!: koder and keys create send no dollar amounts; the platform's billing decides ([9e88761](https://github.com/foldrun-io/foldrun-cli/commit/9e88761))

## [36.2.2] — 2026-11-28

- fix(cli): print all of --help before exiting ([61e7c5d](https://github.com/foldrun-io/foldrun-cli/commit/61e7c5d))

## [36.2.1] — 2026-11-28

- fix(gateway): on foldrun's own platforms a credential goes only to the API or its listed fronts ([65ec9ce](https://github.com/foldrun-io/foldrun-cli/commit/65ec9ce))

## [36.2.0] — 2026-11-28

### New in the public API

- `foldrun team invites resend`
- `foldrun team invites link`
- `foldrun team invites mine`

- feat(team): invites resend | link | mine | join | decline (FOL-464) ([acb9788](https://github.com/foldrun-io/foldrun-cli/commit/acb9788))

## [36.1.10] — 2026-11-28

- fix(gateway): a dashboard sign-in gets its API's fronts, never the dashboard as Claude Code's gateway ([5a2453a](https://github.com/foldrun-io/foldrun-cli/commit/5a2453a))

## [36.1.9] — 2026-11-28

- fix(ci): a wrong attestations answer at registry.npmjs.org is checked through registry.npmjs.com ([9295023](https://github.com/foldrun-io/foldrun-cli/commit/9295023))

### deps

- @foldrun/core 32.1.4 ([d65d6e4](https://github.com/foldrun-io/foldrun-cli/commit/d65d6e4))

## [36.1.8] — 2026-11-28

- fix(ci): the signature check keeps no shared cache, and says what a wrong registry answer is ([6951c0d](https://github.com/foldrun-io/foldrun-cli/commit/6951c0d))

### deps

- @foldrun/core 32.1.3 ([6f727c1](https://github.com/foldrun-io/foldrun-cli/commit/6f727c1))

## [36.1.7] — 2026-11-28

- fix(ci): the pinned npm in a folder of the run's own, its bytes pinned ([439c2bc](https://github.com/foldrun-io/foldrun-cli/commit/439c2bc))

## [36.1.6] — 2026-11-28

### deps

- @foldrun/core 32.1.2 ([f1eebba](https://github.com/foldrun-io/foldrun-cli/commit/f1eebba))

## [36.1.5] — 2026-11-28

### deps

- @foldrun/core 32.1.1 ([56f15a5](https://github.com/foldrun-io/foldrun-cli/commit/56f15a5))

## [36.1.4] — 2026-11-28

- ci(security): ask the registry again on any answer that is not a verdict ([1b316e6](https://github.com/foldrun-io/foldrun-cli/commit/1b316e6))

## [36.1.3] — 2026-11-28

### docs

- sync api.md (the session moves between a login's accounts, FOL-464) ([740e4f0](https://github.com/foldrun-io/foldrun-cli/commit/740e4f0))

## [36.1.2] — 2026-11-28

- test(code): compare the message as typed, past the folder note a first cloud turn carries (FOL-462) ([ef41179](https://github.com/foldrun-io/foldrun-cli/commit/ef41179))
- fix(code): a cloud turn under bypass lists the folder once, and knows where the folder is on the computer (FOL-462) ([75c115b](https://github.com/foldrun-io/foldrun-cli/commit/75c115b))

## [36.1.1] — 2026-11-27

### deps

- @foldrun/core 32.1.0 ([6a9a227](https://github.com/foldrun-io/foldrun-cli/commit/6a9a227))

## [36.1.0] — 2026-11-27

- feat(browser): name the driver in the window's badge (FOL-451) ([ecdf2a9](https://github.com/foldrun-io/foldrun-cli/commit/ecdf2a9))

## [36.0.3] — 2026-11-27

### docs

- sync budgets-and-billing (FOL-456) ([05d5a5b](https://github.com/foldrun-io/foldrun-cli/commit/05d5a5b))

## [36.0.2] — 2026-11-27

### deps

- @foldrun/core 32.0.2 ([d26804b](https://github.com/foldrun-io/foldrun-cli/commit/d26804b))

## [36.0.1] — 2026-11-27

### deps

- @foldrun/core 32.0.1 ([b3cf097](https://github.com/foldrun-io/foldrun-cli/commit/b3cf097))

## [36.0.0] — 2026-11-27

### Breaking changes

- the CLI now runs on @foldrun/core 32.0.0, a new major. (f2dea54)

### billing

- renewal in billing plans, renew-from-card, plan cancel in the grace (FOL-452) ([ac6e32e](https://github.com/foldrun-io/foldrun-cli/commit/ac6e32e))

### deps

- @foldrun/core 32.0.0 ([f2dea54](https://github.com/foldrun-io/foldrun-cli/commit/f2dea54))

### docs

- sync from foldrun-docs (FOL-452 plan renewal) ([8086d9d](https://github.com/foldrun-io/foldrun-cli/commit/8086d9d))

## [35.0.1] — 2026-11-27

### docs

- sync from foldrun-docs (FOL-444 debate and review in cloud steps) ([0227a85](https://github.com/foldrun-io/foldrun-cli/commit/0227a85))

## [35.0.0] — 2026-11-27

### Breaking changes

- the CLI now runs on @foldrun/core 31.0.0, a new major. (021dc93)

### deps

- @foldrun/core 31.0.0 ([021dc93](https://github.com/foldrun-io/foldrun-cli/commit/021dc93))

### docs

- sync flows.md (a check that ends the run, FOL-450) ([d22bfe6](https://github.com/foldrun-io/foldrun-cli/commit/d22bfe6))

## [34.15.1] — 2026-11-27

### docs

- sync flows.md (FOLDRUN_STEP_ATTEMPT_ID, FOL-449) ([b13510b](https://github.com/foldrun-io/foldrun-cli/commit/b13510b))

## [34.15.0] — 2026-11-27

### FOL-418

- foldrun check says the second-opinion warnings (#352) ([0abeb89](https://github.com/foldrun-io/foldrun-cli/commit/0abeb89))

## [34.14.0] — 2026-11-27

### docs

- sync bundled docs (FOL-418's agents.md and cli.md), unblocks the dev gate ([7057756](https://github.com/foldrun-io/foldrun-cli/commit/7057756))

### FOL-418

- /model second — a second opinion from another provider's model (#349) ([55f7fe2](https://github.com/foldrun-io/foldrun-cli/commit/55f7fe2))

## [34.13.1] — 2026-11-27

### deps

- @foldrun/core 30.1.0 ([bc6b226](https://github.com/foldrun-io/foldrun-cli/commit/bc6b226))

## [34.13.0] — 2026-11-27

- test(billing): the pay-as-you-go refusal's new words (FOL-385, e808b66) — main was red on the old ones ([e988074](https://github.com/foldrun-io/foldrun-cli/commit/e988074))
- feat(billing): a wallet-only account in billing, billing plans and pay-as-you-go — no plan, the wallet pays as it goes, its limit a month (FOL-385) ([e808b66](https://github.com/foldrun-io/foldrun-cli/commit/e808b66))
- test(code): cli-code-session.test.ts in three files — it ran 5.5 min after FOL-434 and CI cuts a file at 3 min ([a8c3b9f](https://github.com/foldrun-io/foldrun-cli/commit/a8c3b9f))
- feat(code): one keyboard reader; / and @ lists during a turn; questions wait for a typing pause (FOL-434) ([5f43c3e](https://github.com/foldrun-io/foldrun-cli/commit/5f43c3e))

### docs

- sync bundled docs — pay as you go with no plan (FOL-385) ([0bb7df2](https://github.com/foldrun-io/foldrun-cli/commit/0bb7df2))

## [34.12.0] — 2026-11-27

- test(code): the coder upgrade against the templates releases wrote, and only over the file it read (FOL-415, Codex) ([6a95e9e](https://github.com/foldrun-io/foldrun-cli/commit/6a95e9e))
- feat(code): the cloud coder carries koder's mark; an unedited coder from an earlier foldrun code is brought up to date (FOL-415) ([0b73886](https://github.com/foldrun-io/foldrun-cli/commit/0b73886))

## [34.11.0] — 2026-11-27

- feat(code): koder's mark carries foldrun's logo on pull requests, issues and exports (FOL-415) ([0bd5b21](https://github.com/foldrun-io/foldrun-cli/commit/0bd5b21))

## [34.10.1] — 2026-11-27

### docs

- sync agents.md (FOL-438) ([e8e17b6](https://github.com/foldrun-io/foldrun-cli/commit/e8e17b6))

## [34.10.0] — 2026-11-27

- test(code): koder's mark test in its own file — cli-code-session.test.ts went past the 180 s per-file limit on CI (FOL-415) ([b952dbc](https://github.com/foldrun-io/foldrun-cli/commit/b952dbc))
- test(code): the table timing bound fits a CI runner (1262 ms there; main red since 66ec8e1) ([392993f](https://github.com/foldrun-io/foldrun-cli/commit/392993f))
- fix(code): koder's User-Agent on the library, version, usage and transcribe requests (FOL-415, Codex) ([43b22cc](https://github.com/foldrun-io/foldrun-cli/commit/43b22cc))
- fix(code): koder's mark stays out of a cloud task (the person's words, shown as the run's task); MCP sessions and sign-in carry koder's names (FOL-415, Codex) ([c4ed202](https://github.com/foldrun-io/foldrun-cli/commit/c4ed202))
- feat(code): koder's mark on commits, pull requests, issues, exports, User-Agent and MCP (FOL-415) ([e297fb8](https://github.com/foldrun-io/foldrun-cli/commit/e297fb8))

## [34.9.0] — 2026-11-27

- feat(code): trusted sessions — messages into a running turn, the answer sent back (FOL-345) ([66ec8e1](https://github.com/foldrun-io/foldrun-cli/commit/66ec8e1))
- fix(usage): rates says tokens come from the wallet, plan credits first, when the account's terms say so (FOL-384) ([bf77b79](https://github.com/foldrun-io/foldrun-cli/commit/bf77b79))

### docs

- sync budgets-and-billing and cli from foldrun-docs (FOL-384) ([29eab7d](https://github.com/foldrun-io/foldrun-cli/commit/29eab7d))

## [34.8.0] — 2026-11-27

- fix(code): turnSteps in the CodePrefs type (the release's typecheck failed on 883c1cc) ([79c04dc](https://github.com/foldrun-io/foldrun-cli/commit/79c04dc))
- feat(code): no step limit per turn by default; /permissions steps <n>|off sets one, kept for the person (owner, 27 Nov 2026) ([883c1cc](https://github.com/foldrun-io/foldrun-cli/commit/883c1cc))
- fix(code): a turn that did not finish always says why and how to go on — the step limit, a cut-off reply, no result (FOL-426) ([cd07e9f](https://github.com/foldrun-io/foldrun-cli/commit/cd07e9f))
- fix(code): a paste never sends — it waits on the line and Enter sends it, with or without the terminal's paste marks (FOL-423) ([d960935](https://github.com/foldrun-io/foldrun-cli/commit/d960935))

## [34.7.1] — 2026-11-27

### docs

- sync api-usage, cli and runs from foldrun-docs (FOL-386 left them stale; dev's gate failed on it) ([c3d9749](https://github.com/foldrun-io/foldrun-cli/commit/c3d9749))

## [34.7.0] — 2026-11-27

- feat(billing): `billing` and `billing plans` show the storage the plan includes (FOL-386) ([053dc7c](https://github.com/foldrun-io/foldrun-cli/commit/053dc7c))
- fix(code): line editing during a turn is grapheme-safe — widths, cuts and the cursor by grapheme (emoji, flags, vowel signs), a paste is text not keys, Esc then Enter sends, repaint after a reflow (FOL-348, Codex rounds 1–8) ([a3eac8d](https://github.com/foldrun-io/foldrun-cli/commit/a3eac8d))
- feat(code): the cursor shows in the input line while a turn runs, and ←/→/Home/End edit the typed line (FOL-348) ([a7b57c3](https://github.com/foldrun-io/foldrun-cli/commit/a7b57c3))

## [34.6.0] — 2026-11-27

- feat(routes): production's Iran front approved for api.foldrun.io (FOL-402) ([87dccb2](https://github.com/foldrun-io/foldrun-cli/commit/87dccb2))

## [34.5.0] — 2026-11-27

- feat(billing): foldrun billing plan starter|pro|max — Starter listed, bought, a move down at the renewal (FOL-413) ([ac3c2ff](https://github.com/foldrun-io/foldrun-cli/commit/ac3c2ff))

### test

- the old-plan refusal is shown with scale; starter is a size now (FOL-413) ([ebfca1e](https://github.com/foldrun-io/foldrun-cli/commit/ebfca1e))

## [34.4.1] — 2026-11-27

### docs

- sync api-usage (foldrun_debate server tool, FOL-416) ([7daab52](https://github.com/foldrun-io/foldrun-cli/commit/7daab52))

## [34.4.0] — 2026-11-27

- feat(cli): doctor's road test, route fallback to approved fronts, Claude Code address move (FOL-402) ([6e8c626](https://github.com/foldrun-io/foldrun-cli/commit/6e8c626))

## [34.3.0] — 2026-11-27

- feat(code): every tool foldrun's API runs is on by default — search, fetch and browse without tools: [web], and extract, generate, docs as the API offers them (FOL-412) ([47b6ec3](https://github.com/foldrun-io/foldrun-cli/commit/47b6ec3))

## [34.2.1] — 2026-11-27

- test(code): the stub's unanswered cloud call waits 2 s, not 30 s — the file went past its 180 s cap on dev's gate ([0a2d0e5](https://github.com/foldrun-io/foldrun-cli/commit/0a2d0e5))

### deps

- @foldrun/core 29.7.1 ([0a8b4ec](https://github.com/foldrun-io/foldrun-cli/commit/0a8b4ec))

## [34.2.0] — 2026-11-26

- chore(hooks): hooks synced from foldrun-infra — CircleCI removed (FOL-404) ([3d24d17](https://github.com/foldrun-io/foldrun-cli/commit/3d24d17))
- feat(code): /permissions bypass asks no question — every yes/no koder asks is answered yes (FOL-411) ([bfb7b61](https://github.com/foldrun-io/foldrun-cli/commit/bfb7b61))

## [34.1.1] — 2026-11-26

### docs

- sync from foldrun-docs (FOL-397's /permissions page) — dev's gate failed on the stale copy ([96f96e8](https://github.com/foldrun-io/foldrun-cli/commit/96f96e8))

## [34.1.0] — 2026-11-26

- feat(code): cloud_jobs path — a job on one repository inside a folder of repositories; identity re-checked before pack, apply and /undo (FOL-351) ([9f2a96e](https://github.com/foldrun-io/foldrun-cli/commit/9f2a96e))

## [34.0.0] — 2026-11-26

### Breaking changes

- /permissions bypass no longer ends with the session; it (ca559f2)

- feat(code): /permissions remembers the last choice for the next session (FOL-397) ([ca559f2](https://github.com/foldrun-io/foldrun-cli/commit/ca559f2))

## [33.7.3] — 2026-11-26

### deps

- @foldrun/core 29.7.0 ([3972431](https://github.com/foldrun-io/foldrun-cli/commit/3972431))

## [33.7.2] — 2026-11-26

- fix(code): /where web says why search and fetch were not offered; a failed gateway ask is made again at the next message (FOL-332) ([feb918d](https://github.com/foldrun-io/foldrun-cli/commit/feb918d))

## [33.7.1] — 2026-11-26

- fix(code): a server started outside the sandbox says it lasts the turn, and a later turn is told why its job is gone (FOL-331) ([faccb25](https://github.com/foldrun-io/foldrun-cli/commit/faccb25))

## [33.7.0] — 2026-11-26

### New in the public API

- the `--resources` flag
- the `--no-resources` flag

- fix(code): --resources and --no-resources set this session's budget, a value that cannot be read is refused (FOL-330) ([b026060](https://github.com/foldrun-io/foldrun-cli/commit/b026060))

## [33.6.1] — 2026-11-26

### deps

- @foldrun/core 29.6.1 ([c699299](https://github.com/foldrun-io/foldrun-cli/commit/c699299))

## [33.6.0] — 2026-11-26

- feat(code): cloud jobs take many tasks on both paths, start at once and return as each finishes; the platform's room is the limit (FOL-382) ([ad0a8c7](https://github.com/foldrun-io/foldrun-cli/commit/ad0a8c7))

## [33.5.0] — 2026-11-26

- perf(code): FOL-383 — the local web module and the frontmatter reader load only when the agent has web (FOL-265 ceilings) ([303e51d](https://github.com/foldrun-io/foldrun-cli/commit/303e51d))
- fix(code): FOL-383 Codex round 3 — the site limits shown with a search, asking said for this computer's turns, a page read in its own charset ([5f3a8b0](https://github.com/foldrun-io/foldrun-cli/commit/5f3a8b0))
- fix(code): FOL-383 Codex round 2 — direct connections only, the whole query or address shown, the web follows a cloud session, one wording for web asking, one deadline over redirects ([44f3d28](https://github.com/foldrun-io/foldrun-cli/commit/44f3d28))
- fix(code): FOL-383 Codex round 1 — web needs the agent's grant, no server tools on plan turns, scripts do not drive a browser unasked, mapped IPv6 and redirect checks ([0187523](https://github.com/foldrun-io/foldrun-cli/commit/0187523))
- feat(code): the web in the cloud by default, search, fetch and browse here with /where web here; web calls unasked unless /permissions web ask (FOL-383) ([78ac822](https://github.com/foldrun-io/foldrun-cli/commit/78ac822))

## [33.4.1] — 2026-11-26

- test(code): FOL-380's terminal tests in their own file — cli-code-session.test.ts ran past the 180 s per-file limit on CI with them ([27e8d3e](https://github.com/foldrun-io/foldrun-cli/commit/27e8d3e))
- fix(code): a slash command typed during a turn runs beside it or after it, never sent to the agent (FOL-380) ([7ed4ea0](https://github.com/foldrun-io/foldrun-cli/commit/7ed4ea0))

## [33.4.0] — 2026-11-26

- feat(code): the transcript tells apart what the person sent (❯/┃), koder's answer (◆) and the coding (│ gutter); scripts' output unchanged; whitespace-only edits shown (FOL-356) ([dea47e3](https://github.com/foldrun-io/foldrun-cli/commit/dea47e3))

### deps

- @foldrun/core 29.6.0 ([e8702a9](https://github.com/foldrun-io/foldrun-cli/commit/e8702a9))

## [33.3.1] — 2026-11-26

### deps

- @foldrun/core 29.5.1 ([fbdae37](https://github.com/foldrun-io/foldrun-cli/commit/fbdae37))

## [33.3.0] — 2026-11-26

- feat(code): the running-turn screen drawn in place, roomier, setup reads in parallel (FOL-342); background jobs under the working line, /status jobs on|off (FOL-343) ([e714991](https://github.com/foldrun-io/foldrun-cli/commit/e714991))

### deps

- @foldrun/core 29.5.0 (jobs option, FOL-343; sandbox git scan, FOL-334) ([2f83b33](https://github.com/foldrun-io/foldrun-cli/commit/2f83b33))

### docs

- sync cli.md (/status jobs, FOL-343) ([c666cb5](https://github.com/foldrun-io/foldrun-cli/commit/c666cb5))

## [33.2.0] — 2026-11-26

- fix(code): the lead on a running turn's input line is joined by a no-break space, so it is never taken for the idle prompt (FOL-339) ([72f8417](https://github.com/foldrun-io/foldrun-cli/commit/72f8417))
- feat(code): the input line under a running turn carries the prompt's lead, account · project (FOL-339) ([775ec97](https://github.com/foldrun-io/foldrun-cli/commit/775ec97))

### deps

- @foldrun/core 29.4.0, pinned exactly — a core release no longer breaks a fresh install ([5dd9671](https://github.com/foldrun-io/foldrun-cli/commit/5dd9671))

### docs

- sync (FOL-337, FOL-338, FOL-340) ([b932fee](https://github.com/foldrun-io/foldrun-cli/commit/b932fee))

## [33.1.2] — 2026-11-26

### deps

- @foldrun/core ^29.2.2 ([7657323](https://github.com/foldrun-io/foldrun-cli/commit/7657323))

## [33.1.1] — 2026-11-26

- build(deps): bump actions/create-github-app-token (#244) ([03b3f90](https://github.com/foldrun-io/foldrun-cli/commit/03b3f90))

## [33.1.0] — 2026-11-25

### New in the public API

- the `--auto` flag

- ci(release-merge): read a ci run's conclusion itself — the API's status=success filter missed a green re-run ([a4c9789](https://github.com/foldrun-io/foldrun-cli/commit/a4c9789))
- feat(code): /update — take the latest foldrun and start again, check, auto-update on/off; /restart merged in (FOL-335) (#298) ([e52ccbd](https://github.com/foldrun-io/foldrun-cli/commit/e52ccbd))
- fix(code): a patch that was refused is not listed as a change — the footer waits for the call's result (FOL-294) ([d7cb94f](https://github.com/foldrun-io/foldrun-cli/commit/d7cb94f))

### feat

- one command to qualify a vendor's browser through the vendor door — on-list loads, off-list refused, key never shown (FOL-151) ([6ab26d2](https://github.com/foldrun-io/foldrun-cli/commit/6ab26d2))

## [33.0.3] — 2026-11-25

### deps

- @foldrun/core ^29.2.1 — the local sandbox runs commands in a folder that is no git repository on Linux (FOL-333) ([45bbaa1](https://github.com/foldrun-io/foldrun-cli/commit/45bbaa1))

### test

- npm test runs with its own temp root under /tmp, so stray project files in the system temp folder cannot fail it ([c259de0](https://github.com/foldrun-io/foldrun-cli/commit/c259de0))

## [33.0.2] — 2026-11-25

- fix(koder): --version names the version that runs — a staged update after foldrun update or an auto-update — not the installed files ([f154ad1](https://github.com/foldrun-io/foldrun-cli/commit/f154ad1))
- fix(code): the memory watchdog finds ps by its path — a turn replaces PATH, and it saw nothing (FOL-240) ([d389eae](https://github.com/foldrun-io/foldrun-cli/commit/d389eae))
- fix(cli): load commands with a Windows-compatible module specifier ([0006c64](https://github.com/foldrun-io/foldrun-cli/commit/0006c64))

### ci

- Windows smoke job (the CLI installed and run from PowerShell) (#292) ([a564d34](https://github.com/foldrun-io/foldrun-cli/commit/a564d34))

## [33.0.1] — 2026-11-25

### docs

- sync (FOL-327) ([027b149](https://github.com/foldrun-io/foldrun-cli/commit/027b149))

## [33.0.0] — 2026-11-25

### Breaking changes

- the CLI now runs on @foldrun/core 29.2.0, a new major. (79d7f70)

- fix(code): a cloud agent's question in a script's turn (-p, or no terminal) is told on stderr with the command that answers it, never a list (FOL-298) ([6c73734](https://github.com/foldrun-io/foldrun-cli/commit/6c73734))
- fix(code-worker): lsof's mount warning compared case-folded on a Mac and by its name as written (Codex round 2) ([a984a54](https://github.com/foldrun-io/foldrun-cli/commit/a984a54))
- fix(code-worker): a mount lsof cannot stat elsewhere is no doubt about the copy — with Docker running, a worker's slot never came back ([2f5bf56](https://github.com/foldrun-io/foldrun-cli/commit/2f5bf56))
- test(code): the FOL-298 terminal tests end bounded — they hung CI and the release for hours; test steps get limits ([3857667](https://github.com/foldrun-io/foldrun-cli/commit/3857667))

### deps

- @foldrun/core ^29.2.0 ([79d7f70](https://github.com/foldrun-io/foldrun-cli/commit/79d7f70))

## [32.8.2] — 2026-11-25

### docs

- sync (FOL-215) ([3caf75a](https://github.com/foldrun-io/foldrun-cli/commit/3caf75a))

## [32.8.1] — 2026-11-25

- fix(code): a cloud question waiting behind another is asked only while still open; cleanup runs however following ends; the Esc hint names the question (Codex, FOL-298) ([22ca952](https://github.com/foldrun-io/foldrun-cli/commit/22ca952))

### deps

- @foldrun/core ^27.12.0 (Symbols, FOL-297) ([bd844c6](https://github.com/foldrun-io/foldrun-cli/commit/bd844c6))

### docs

- sync (FOL-297 symbols) ([a930c29](https://github.com/foldrun-io/foldrun-cli/commit/a930c29))
- sync (FOL-298) ([bcd3021](https://github.com/foldrun-io/foldrun-cli/commit/bcd3021))

## [32.8.0] — 2026-11-25

### New in the public API

- the `--media` flag

- feat(code): a cloud agent's question in a cloud turn — shown here as a local one is, the answer sent to the run; taken back when answered elsewhere or the run ends; in a script's turn said on stderr with the command that answers it (FOL-298) ([ce6b014](https://github.com/foldrun-io/foldrun-cli/commit/ce6b014))
- test(code): the ask_person PTY test needs no sandbox — on Linux CI none starts (no bubblewrap) and the turn stopped before the question (FOL-314) ([faf7b88](https://github.com/foldrun-io/foldrun-cli/commit/faf7b88))
- fix(code): a Symbols location from an added folder marks the turn private, as Read does (Codex, FOL-297) ([9a310e6](https://github.com/foldrun-io/foldrun-cli/commit/9a310e6))
- fix(code): Symbols is unasked exactly when a command inside the sandbox is — its server can write the folder (Codex, FOL-297) ([674a769](https://github.com/foldrun-io/foldrun-cli/commit/674a769))
- feat(code): Symbols on this computer — offered inside the sandbox, unasked like Read, its language servers installed into the project's package cache and run inside the walls (FOL-297) ([312f888](https://github.com/foldrun-io/foldrun-cli/commit/312f888))
- fix(code): long ask choices measured in screen cells (Codex, FOL-314) ([e1abeb3](https://github.com/foldrun-io/foldrun-cli/commit/e1abeb3))
- fix(code): the ask list closes when the turn is stopped or the keyboard closes; long choices shown whole (Codex, FOL-314) ([b36c737](https://github.com/foldrun-io/foldrun-cli/commit/b36c737))
- feat(code): ask_person in local turns — the platform's shape, a list of choices or the person's own words at the keyboard, refused with nobody to ask or for a sub-agent; only an answer the question gave counts (FOL-314) ([2d4f27e](https://github.com/foldrun-io/foldrun-cli/commit/2d4f27e))
- fix(code): only a launch the person was asked about ends what ran on inside (Codex, FOL-296) ([8a89625](https://github.com/foldrun-io/foldrun-cli/commit/8a89625))
- fix(code): a server outside the sandbox — starting it ends what ran on inside; while it lives no earlier always stands; its groups watched apart from the job list (Codex, FOL-296) ([46d5a66](https://github.com/foldrun-io/foldrun-cli/commit/46d5a66))
- fix(code): a server outside the sandbox is live while its group is; none starts while jobs run inside; cloud agents' changes are asked while it runs (Codex, FOL-296) ([a052818](https://github.com/foldrun-io/foldrun-cli/commit/a052818))
- fix(code): while a server runs outside the sandbox, the agent's commands and changes here are asked, and the question says why; outside jobs run /bin/bash (Codex, FOL-296) ([3465cc0](https://github.com/foldrun-io/foldrun-cli/commit/3465cc0))
- feat(code): a dev server outside the sandbox — bash_outside run_in_background (asked), job o1 read unasked, typed into asked, never reachable from Bash; the agent is told how to test its app in the browser (FOL-296) ([fd29a3f](https://github.com/foldrun-io/foldrun-cli/commit/fd29a3f))
- fix(code): /undo's copy of an Edit across files — the same 16 MB bound as core, kept under the real file (Codex, FOL-294) ([a56111d](https://github.com/foldrun-io/foldrun-cli/commit/a56111d))
- fix(code): /undo groups an Edit's files as core does — by the real file (Codex, FOL-294) ([0a188e7](https://github.com/foldrun-io/foldrun-cli/commit/0a188e7))
- feat(code): Edit across files — asked once with every change under its file, inside only when all are, /undo keeps and takes back each file (FOL-294) ([a3cb5ff](https://github.com/foldrun-io/foldrun-cli/commit/a3cb5ff))
- feat(code): background jobs — input asked every time outside the sandbox with no always, reading and stopping unasked, shown in the transcript (FOL-293) ([b8b6848](https://github.com/foldrun-io/foldrun-cli/commit/b8b6848))
- fix(code): allowed_domains as a call argument is refused on this computer too (Codex, FOL-267) ([1c792cf](https://github.com/foldrun-io/foldrun-cli/commit/1c792cf))
- fix(code): an agent held to allowed_domains is refused on this computer — the window kept open cannot keep the hold between calls; web.actions checked on every core (Codex, FOL-267) ([465960a](https://github.com/foldrun-io/foldrun-cli/commit/465960a))
- fix(code): web.browse locally — account file unreadable refuses, web.actions holds, url on every call when held to sites, files read again after 30 s, context settings named not applied (Codex, FOL-267) ([c47a294](https://github.com/foldrun-io/foldrun-cli/commit/c47a294))
- feat(code): the agent's web.browse block holds on this computer as in the cloud — kept, refused by name, or noted (FOL-267) ([1559913](https://github.com/foldrun-io/foldrun-cli/commit/1559913))
- fix(browser): browser mcp's web — a cancelled call is skipped or stopped; the first list waits for the gallery (FOL-267, Codex) ([2badbd3](https://github.com/foldrun-io/foldrun-cli/commit/2badbd3))
- feat(browser): browser mcp serves the cloud's full web tool beside the six (FOL-267) ([a32ea85](https://github.com/foldrun-io/foldrun-cli/commit/a32ea85))
- fix(code): web on this computer checks all of work/ for links, and a scan it could not finish refuses (FOL-267, Codex) ([65cd418](https://github.com/foldrun-io/foldrun-cli/commit/65cd418))
- fix(code): web on this computer — the question says it runs outside the sandbox and shows every step; state refused; links and a stopped turn run nothing (FOL-267, Codex) ([54b0b87](https://github.com/foldrun-io/foldrun-cli/commit/54b0b87))
- feat(code): the local agent browses with the cloud's web action=browse, in this computer's Chrome window (FOL-267) ([2078a16](https://github.com/foldrun-io/foldrun-cli/commit/2078a16))
- feat(keys): keys set <id> --media text|as-is (FOL-268) ([ee4bfd5](https://github.com/foldrun-io/foldrun-cli/commit/ee4bfd5))
- test(code): FOL-318's fake stdin passes the typecheck (cast through unknown) ([2e2f473](https://github.com/foldrun-io/foldrun-cli/commit/2e2f473))
- test(code): /permissions rm's question now ends with (Esc to go back) (FOL-318) ([da37d0b](https://github.com/foldrun-io/foldrun-cli/commit/da37d0b))
- fix(code): Esc leaves a menu's follow-up question instead of typing ^[ into it (FOL-318) ([e95c6da](https://github.com/foldrun-io/foldrun-cli/commit/e95c6da))

### deps

- @foldrun/core ^27.10.0 (background jobs, Edit edits, ENGINE_TOOLS from engine-loop, ctx.shell — FOL-293–296) ([8b97dff](https://github.com/foldrun-io/foldrun-cli/commit/8b97dff))

### docs

- sync (FOL-297) ([099659e](https://github.com/foldrun-io/foldrun-cli/commit/099659e))
- sync bundled docs (FOL-321 web_search cache) ([f3bbf1d](https://github.com/foldrun-io/foldrun-cli/commit/f3bbf1d))
- sync (FOL-313 web_browse) ([219d4f4](https://github.com/foldrun-io/foldrun-cli/commit/219d4f4))
- sync (FOL-319, FOL-320) ([763b0b5](https://github.com/foldrun-io/foldrun-cli/commit/763b0b5))
- sync (FOL-314) ([fad6064](https://github.com/foldrun-io/foldrun-cli/commit/fad6064))
- sync cli.md (FOL-296) ([b3e6f64](https://github.com/foldrun-io/foldrun-cli/commit/b3e6f64))
- sync agents.md, hooks.md (FOL-294) ([0ffdabc](https://github.com/foldrun-io/foldrun-cli/commit/0ffdabc))
- sync agents.md, cli.md (FOL-293) ([366be54](https://github.com/foldrun-io/foldrun-cli/commit/366be54))
- sync from foldrun-docs (security#people anchors, FOL-317) ([cccff41](https://github.com/foldrun-io/foldrun-cli/commit/cccff41))
- sync browser.md (FOL-267) ([3c16c71](https://github.com/foldrun-io/foldrun-cli/commit/3c16c71))
- sync browser.md, cli.md, tools.md (FOL-267) ([002b118](https://github.com/foldrun-io/foldrun-cli/commit/002b118))
- sync api.md, cli.md (FOL-268 mediaToText) ([8aa2903](https://github.com/foldrun-io/foldrun-cli/commit/8aa2903))
- sync api.md, notifications.md, security.md (FOL-317) ([f9be412](https://github.com/foldrun-io/foldrun-cli/commit/f9be412))

## [32.7.0] — 2026-11-25

- fix(code): a gitignored image is not offered as it is in the cloud — the cloud's copy leaves it out (FOL-268, Codex) ([38b7140](https://github.com/foldrun-io/foldrun-cli/commit/38b7140))
- fix(code): media: read with core's YAML reader; in the cloud an image inside the folder can be looked at as it is (FOL-268, Codex) ([c8f9e1c](https://github.com/foldrun-io/foldrun-cli/commit/c8f9e1c))
- feat(code): the agent's media: as-is starts a named image's list at 'as it is' (FOL-268) ([b02ec78](https://github.com/foldrun-io/foldrun-cli/commit/b02ec78))
- fix(code): the cursor comes back on a signal during the working line; no working line with --output-format json (Codex) ([8ac2b08](https://github.com/foldrun-io/foldrun-cli/commit/8ac2b08))
- fix(code): a chosen file's identity includes size and change times — a reused inode number is not the same file (dev gate, FOL-268) ([8cde9f6](https://github.com/foldrun-io/foldrun-cli/commit/8cde9f6))
- fix(code): 'working' shows the moment Enter sends a message (the setup's round trips left the screen still for a second); the cursor hidden while it redraws ([2a55fa4](https://github.com/foldrun-io/foldrun-cli/commit/2a55fa4))
- feat(code): an image named in a message can go to the model as it is, with its token estimate, kept in the conversation (FOL-268 slice 2; needs core 27.9.0) ([8784843](https://github.com/foldrun-io/foldrun-cli/commit/8784843))
- Revert "docs: sync from foldrun-docs" — it carried another session's uncommitted docs edits (api.md, security.md) ([45c2722](https://github.com/foldrun-io/foldrun-cli/commit/45c2722))
- fix(code): chosen file opened non-blocking and its size checked again (FOL-268, Codex) ([41bdcbb](https://github.com/foldrun-io/foldrun-cli/commit/41bdcbb))
- fix(code): named files — a hidden file always asked, the bytes read are the file chosen (inode, no link followed), a file outside the folder shown by its path (FOL-268, Codex) ([15d0cf3](https://github.com/foldrun-io/foldrun-cli/commit/15d0cf3))
- fix(code): named files — a link shown and sent as its target, a kept choice only for an @path inside the folder, no upload without a terminal to ask, a skipped file keeps the message (FOL-268, Codex) ([ff3cb5e](https://github.com/foldrun-io/foldrun-cli/commit/ff3cb5e))
- feat(code): files named in a message are read into text on foldrun's servers — into text for the agent, or just the text with no model call; kept per kind, listed in /permissions (FOL-268 slice 1) ([ab77fab](https://github.com/foldrun-io/foldrun-cli/commit/ab77fab))

### deps

- @foldrun/core ^27.9.0 (images on the engine, FOL-295/FOL-268) ([b7f742e](https://github.com/foldrun-io/foldrun-cli/commit/b7f742e))

### docs

- sync agents.md (media:, FOL-268) ([251b931](https://github.com/foldrun-io/foldrun-cli/commit/251b931))
- sync api.md and security.md from foldrun-docs (FOL-316) ([c21deed](https://github.com/foldrun-io/foldrun-cli/commit/c21deed))
- sync from foldrun-docs (server tools on the gateway, FOL-313; and pages changed upstream) ([74b88cd](https://github.com/foldrun-io/foldrun-cli/commit/74b88cd))
- sync api.md and security.md from foldrun-docs (FOL-315) ([c74896a](https://github.com/foldrun-io/foldrun-cli/commit/c74896a))
- sync from foldrun-docs ([0ff666f](https://github.com/foldrun-io/foldrun-cli/commit/0ff666f))

## [32.6.1] — 2026-11-25

### deps

- @foldrun/core ^27.8.2 ([fd467d8](https://github.com/foldrun-io/foldrun-cli/commit/fd467d8))

## [32.6.0] — 2026-11-25

### New in the public API

- the `--sent` flag
- the `--with` flag

- fix(code): --with check reads the flag's type, so the switch test sees no boolean (FOL-307) ([8a6b2e0](https://github.com/foldrun-io/foldrun-cli/commit/8a6b2e0))
- fix(code): --json refuses an older platform's inbox for --with/--sent too (FOL-307, Codex) ([24f377d](https://github.com/foldrun-io/foldrun-cli/commit/24f377d))
- fix(code): /sessions <id> keeps the id's case; an older platform's inbox is never shown as a thread; only a time is printed from at (FOL-307, Codex) ([d3afd13](https://github.com/foldrun-io/foldrun-cli/commit/d3afd13))
- feat(code): /sessions <id> shows the thread with a session; a sent message is a line of it; sessions messages --with/--sent (FOL-307) ([46308d5](https://github.com/foldrun-io/foldrun-cli/commit/46308d5))
- fix(code): during a turn's setup every question hands the keyboard back after it too (FOL-306, Codex) ([3054b69](https://github.com/foldrun-io/foldrun-cli/commit/3054b69))
- fix(code): the keyboard is handed back only when the turn's setup asks; a draft is cut by characters (FOL-306, Codex) ([158ce91](https://github.com/foldrun-io/foldrun-cli/commit/158ce91))
- fix(code): the turn's end reads the draft after the handing back (FOL-306, Codex) ([b7ea41f](https://github.com/foldrun-io/foldrun-cli/commit/b7ea41f))
- fix(code): one handing back, its text taken by the first caller only (FOL-306, Codex) ([0df450d](https://github.com/foldrun-io/foldrun-cli/commit/0df450d))
- fix(code): every caller of stop() shares one handing back; a draft keeps its spaces across a prompt (FOL-306, Codex) ([c408f5b](https://github.com/foldrun-io/foldrun-cli/commit/c408f5b))
- fix(code): a draft survives a prompt, keys are read through the turn's lookups, job tickers show what is typed, the keyboard comes back unless the turn is over (FOL-306, Codex) ([60df4c9](https://github.com/foldrun-io/foldrun-cli/commit/60df4c9))
- fix(code): on a turn on this computer what is typed shows on the working line as it is typed (FOL-306) ([7b7de41](https://github.com/foldrun-io/foldrun-cli/commit/7b7de41))

### docs

- sync (FOL-306) ([6e4c00b](https://github.com/foldrun-io/foldrun-cli/commit/6e4c00b))

## [32.5.0] — 2026-11-25

- fix(code): messages_gone passes through codeLocalTurn's own catch (FOL-305, Codex) ([bc10919](https://github.com/foldrun-io/foldrun-cli/commit/bc10919))
- fix(code): a message taken between list and hold is a skipped turn with its notes kept (FOL-305, Codex) ([8dff20c](https://github.com/foldrun-io/foldrun-cli/commit/8dff20c))
- fix(code): a messages-only turn that sends nothing keeps its notes, stops a goal, and is still messages-only on the allowance retry (FOL-305, Codex) ([2435f9a](https://github.com/foldrun-io/foldrun-cli/commit/2435f9a))
- fix(code): a yes at the prompt is taken by the next turn whatever happens; a turn for messages with none left sends nothing (FOL-305, Codex) ([e34bef8](https://github.com/foldrun-io/foldrun-cli/commit/e34bef8))
- feat(code): a message from another session shows at an idle prompt; Enter on an empty line shows it whole and asks once (FOL-305) ([05787ad](https://github.com/foldrun-io/foldrun-cli/commit/05787ad))

### docs

- sync (FOL-305) ([9668d71](https://github.com/foldrun-io/foldrun-cli/commit/9668d71))

## [32.4.0] — 2026-11-25

- fix(code): marginLines counts widths once, linear in the text (FOL-311, Codex) ([a5ac813](https://github.com/foldrun-io/foldrun-cli/commit/a5ac813))
- fix(code): a message is shown whole, a deep indent stays inside the row, a long cut is counted once (FOL-311, Codex) ([509876f](https://github.com/foldrun-io/foldrun-cli/commit/509876f))
- feat(code): the transcript reads as separate blocks — thinking and messages wrap under their margin and keep their line breaks (FOL-311) ([93081ba](https://github.com/foldrun-io/foldrun-cli/commit/93081ba))
- fix(code): pass askSite as core's trailing argument (FOL-312) ([5d0b3e3](https://github.com/foldrun-io/foldrun-cli/commit/5d0b3e3))
- fix(code): a site question still open when the turn ends is withdrawn, its keyboard given back (FOL-312, Codex) ([f02acb1](https://github.com/foldrun-io/foldrun-cli/commit/f02acb1))
- fix(code): a site's yes is for its port, bypass keeps nothing, a question after the turn is a no; deny and reset take asked sites away (FOL-312, Codex) ([1693ec9](https://github.com/foldrun-io/foldrun-cli/commit/1693ec9))
- feat(code): a site the sandbox does not list is asked about by name while the command runs, not sent outside the sandbox (FOL-312) ([fe58549](https://github.com/foldrun-io/foldrun-cli/commit/fe58549))

### deps

- @foldrun/core ^27.8.0 ([1a8afca](https://github.com/foldrun-io/foldrun-cli/commit/1a8afca))

### docs

- sync cli.md (FOL-311) ([3ae197e](https://github.com/foldrun-io/foldrun-cli/commit/3ae197e))

## [32.3.0] — 2026-11-25

- fix(code): tables of many rows — no spread into Math.max (FOL-310, Codex) ([747de42](https://github.com/foldrun-io/foldrun-cli/commit/747de42))
- fix(code): tables — water-fill columns never under the minimum, a wide character always fits its cut, huge tables, a trailing escaped bar (FOL-310, Codex) ([7f4102e](https://github.com/foldrun-io/foldrun-cli/commit/7f4102e))
- feat(code): markdown tables drawn as columns, cells wrapped; one block per row when too narrow (FOL-310) ([aa87624](https://github.com/foldrun-io/foldrun-cli/commit/aa87624))

## [32.2.0] — 2026-11-25

- fix(code): bypass ends with /permissions reset and with a new or resumed conversation; the list ticks it (FOL-308, Codex) ([509a7ac](https://github.com/foldrun-io/foldrun-cli/commit/509a7ac))
- test(code): /permissions list moved by Bypass (FOL-308) ([2ba6e61](https://github.com/foldrun-io/foldrun-cli/commit/2ba6e61))
- feat(code): /permissions bypass — nothing asked for the session, red in the status line (FOL-308) ([0734b38](https://github.com/foldrun-io/foldrun-cli/commit/0734b38))
- fix(code): a this-computer-only session is told the person answers other sessions (/sessions send), not a session_send it does not have (FOL-309) ([a2c2e1c](https://github.com/foldrun-io/foldrun-cli/commit/a2c2e1c))
- fix(doctor): foldrun's koder from another install (global beside a checkout) is not another program ([f606784](https://github.com/foldrun-io/foldrun-cli/commit/f606784))
- feat(code): the header says koder from foldrun.io ([409aae6](https://github.com/foldrun-io/foldrun-cli/commit/409aae6))

### deps

- @foldrun/core ^27.7.0 ([a00d5bd](https://github.com/foldrun-io/foldrun-cli/commit/a00d5bd))
- @foldrun/core ^27.6.0 ([9659713](https://github.com/foldrun-io/foldrun-cli/commit/9659713))
- @foldrun/core ^27.5.1 ([db1b4c4](https://github.com/foldrun-io/foldrun-cli/commit/db1b4c4))

### docs

- sync — edits that would not parse (FOL-292) ([4b74af2](https://github.com/foldrun-io/foldrun-cli/commit/4b74af2))

## [32.1.2] — 2026-11-24

### docs

- sync the bundled docs (git offered only for the cloud, FOL-274) ([0e7c245](https://github.com/foldrun-io/foldrun-cli/commit/0e7c245))

## [32.1.1] — 2026-11-24

- fix(code): a folder that cannot be read leaves the folder-of-repos check unsure, and git is then not offered (FOL-274, Codex round 16) ([2e0f6ff](https://github.com/foldrun-io/foldrun-cli/commit/2e0f6ff))
- fix(code): the folder-of-repos check looks six levels down, and a search it had to cut short offers no git (FOL-274, Codex round 15) ([ff59a22](https://github.com/foldrun-io/foldrun-cli/commit/ff59a22))
- fix(code): /where local+cloud no longer asks for git; the folder-of-repos check looks three levels down, hidden and bare too; the home folder by where it leads (FOL-274, Codex round 14) ([5bd6484](https://github.com/foldrun-io/foldrun-cli/commit/5bd6484))
- fix(code): git is offered only when the session works in the cloud, never in the home folder or around a folder of repositories; a cloud job that would take the folder without git is refused with how to go on (FOL-274) ([5cd6112](https://github.com/foldrun-io/foldrun-cli/commit/5cd6112))

## [32.1.0] — 2026-11-24

### New in the public API

- the `koder` program
- `foldrun sessions`
- the `--output-format` flag
- the `--input-format` flag

- fix(code): messages are held right before the model call, after the MCP servers start, and no text stands in for them; a capped turn count shows N+ (FOL-236, Codex round 12) ([f2fa554](https://github.com/foldrun-io/foldrun-cli/commit/f2fa554))
- fix(code): messages are held just before the turn is sent, read is a call's start, and settling never blocks the reply (FOL-236, Codex round 11) ([529f32b](https://github.com/foldrun-io/foldrun-cli/commit/529f32b))
- fix(code): messages are used the moment the model reads the turn; a renamed project is the session's from then on; /resume <n> picks from the list shown (FOL-236, FOL-264, Codex round 10) ([2aad44b](https://github.com/foldrun-io/foldrun-cli/commit/2aad44b))
- feat(code): one /rename — this conversation (here and on the platform) or this project; /resume lists the project's cloud conversations too (FOL-264) ([12fac98](https://github.com/foldrun-io/foldrun-cli/commit/12fac98))
- fix(code): messages a local turn carries are held, then used only once the model read it; MCP site rules with the sandbox off and mid-turn (FOL-236, FOL-222, Codex round 9) ([4fe61c9](https://github.com/foldrun-io/foldrun-cli/commit/4fe61c9))
- feat(sessions): foldrun sessions lists the project's conversations; a turn on this computer marks the messages it carried used once it was sent (FOL-236) ([49c2b6b](https://github.com/foldrun-io/foldrun-cli/commit/49c2b6b))
- fix(code): a remote MCP server adds one literal site, never back one the person took away, and before the turn's walls go up (FOL-222) ([7357512](https://github.com/foldrun-io/foldrun-cli/commit/7357512))
- feat(code): a server at a web address goes through the sandbox's site list, its site allowed by the person's yes (FOL-222) ([bbdefed](https://github.com/foldrun-io/foldrun-cli/commit/bbdefed))
- test(code): the leftover-job test finds and ends only its own job, by an id in its command line ([c9a679f](https://github.com/foldrun-io/foldrun-cli/commit/c9a679f))
- fix(code): git's top folder keeps a trailing \r; the light test cleans up only its own job; a test follows -p's new where-message ([c4350ea](https://github.com/foldrun-io/foldrun-cli/commit/c4350ea))
- test(code): a ceiling on what an idle session and a turn load, and nothing left running after a turn or /quit (FOL-273) ([933f5ee](https://github.com/foldrun-io/foldrun-cli/commit/933f5ee))
- fix(code): -p — an early Ctrl-C stops the turn before the model and refuses every tool call; applied reads git's config at the repo's top ([978fa74](https://github.com/foldrun-io/foldrun-cli/commit/978fa74))
- fix(code): -p's applied runs git only as the looks-only commands do, from the repo's top; no saved rule under -p; any Ctrl-C is cancelled ([9f34810](https://github.com/foldrun-io/foldrun-cli/commit/9f34810))
- fix(code): -p on this computer — commands need --yes too; applied from git; asks nothing at setup; Ctrl-C is cancelled; the sandbox is closed ([2fa540f](https://github.com/foldrun-io/foldrun-cli/commit/2fa540f))
- feat(code): -p on this computer — no questions; file changes only with --yes, commands in the sandbox (FOL-223) ([8fd0025](https://github.com/foldrun-io/foldrun-cli/commit/8fd0025))
- fix(code): JSON mode holds from the start and to the last byte; stdin messages taken as they come; a failed run says why (FOL-223, FOL-266, Codex) ([9daa284](https://github.com/foldrun-io/foldrun-cli/commit/9daa284))
- test(code): the no-terminal message names -p first (FOL-223) ([fd72d3e](https://github.com/foldrun-io/foldrun-cli/commit/fd72d3e))
- feat(code): -p and JSON output for a script's turn (FOL-223, cloud) ([32258d3](https://github.com/foldrun-io/foldrun-cli/commit/32258d3))
- fix(code): npm install works in the local sandbox; /status says where spent comes from; one session id (FOL-272) ([6bdd260](https://github.com/foldrun-io/foldrun-cli/commit/6bdd260))
- feat(code): koder, the short name for foldrun code; the sandbox said in plain words (FOL-266, FOL-271) ([b0bc8b0](https://github.com/foldrun-io/foldrun-cli/commit/b0bc8b0))

### deps

- @foldrun/core ^27.5.0 (proxy fetch, conversation list and names, hold/use/free); docs synced ([1c9fd8d](https://github.com/foldrun-io/foldrun-cli/commit/1c9fd8d))

### docs

- sync agents.md (FOL-275 reply language) ([b2ba99f](https://github.com/foldrun-io/foldrun-cli/commit/b2ba99f))

### test

- the e2e file has its own script and is not in npm test ([2ca2c9b](https://github.com/foldrun-io/foldrun-cli/commit/2ca2c9b))
- npm test runs every test file; eight were never run, one failing since workspace became project ([902e4c5](https://github.com/foldrun-io/foldrun-cli/commit/902e4c5))

## [32.0.0] — 2026-11-24

### Breaking changes

- foldrun code's removed slash commands no longer work; use the (ba1fbf0)

- feat(code)!: one command per job — /where, /model, /setup, /status; git only for the cloud (FOL-263, FOL-274) ([ba1fbf0](https://github.com/foldrun-io/foldrun-cli/commit/ba1fbf0))

## [31.6.0] — 2026-11-24

- feat(code): suggest cloudhost.ir when the person wants a site, app or API online (FOL-270) ([b614e61](https://github.com/foldrun-io/foldrun-cli/commit/b614e61))

### docs

- sync cli.md from foldrun-docs — /status line and saving tokens (FOL-262, FOL-269) ([ee852a0](https://github.com/foldrun-io/foldrun-cli/commit/ee852a0))

## [31.5.0] — 2026-11-24

- feat(code): a status line under the prompt (FOL-269) ([b6fb925](https://github.com/foldrun-io/foldrun-cli/commit/b6fb925))

## [31.4.0] — 2026-11-24

- feat(code): token hints before a turn that re-reads the conversation (FOL-262) ([febeffc](https://github.com/foldrun-io/foldrun-cli/commit/febeffc))
- perf(code): load the MCP engine only when a server connects; model words from their own module (FOL-265) ([4d10fc7](https://github.com/foldrun-io/foldrun-cli/commit/4d10fc7))

## [31.3.1] — 2026-11-24

### deps

- @foldrun/core ^27.4.0 ([bc91b9c](https://github.com/foldrun-io/foldrun-cli/commit/bc91b9c))

## [31.3.0] — 2026-11-24

- test(code): /st suggests /restart too (FOL-261) ([5b66027](https://github.com/foldrun-io/foldrun-cli/commit/5b66027))
- feat(code): a long session hears of a newer foldrun; /restart takes it (FOL-261) ([e347231](https://github.com/foldrun-io/foldrun-cli/commit/e347231))

## [31.2.0] — 2026-11-24

- feat(code): the session names its account — box, /status, prompt (FOL-260) ([3be16bf](https://github.com/foldrun-io/foldrun-cli/commit/3be16bf))

## [31.1.0] — 2026-11-24

- feat(code): a command typed alone opens its list, as /model does (FOL-259) ([e7789ff](https://github.com/foldrun-io/foldrun-cli/commit/e7789ff))

## [31.0.0] — 2026-11-24

### Breaking changes

- the agent's tools cloud_agents and agent { where: cloud } (e1d675a)
- the `--no-sandbox` flag is gone (it was never deprecated)

- feat(code)!: one cloud model — two places at the start, one kind of cloud job, /cloud-jobs (FOL-258) ([e1d675a](https://github.com/foldrun-io/foldrun-cli/commit/e1d675a))

## [30.9.0] — 2026-11-24

- feat(code): /effort — how hard the model thinks, low to max (FOL-256) ([ae03446](https://github.com/foldrun-io/foldrun-cli/commit/ae03446))

### deps

- @foldrun/core ^27.3.0 ([338616a](https://github.com/foldrun-io/foldrun-cli/commit/338616a))

## [30.8.0] — 2026-11-24

### New in the public API

- `foldrun home`
- `foldrun home migrate`

- fix(home): migrate sets each copied entry's mode from its source (FOL-254) ([00dcd1b](https://github.com/foldrun-io/foldrun-cli/commit/00dcd1b))

### feat

- XDG config, state and cache folders; foldrun home [migrate] (FOL-254) ([251e711](https://github.com/foldrun-io/foldrun-cli/commit/251e711))

## [30.7.0] — 2026-11-24

- feat(code): a local sub-agent's own MCP servers, by the cloud's mcpServers: field (FOL-253) ([9232f14](https://github.com/foldrun-io/foldrun-cli/commit/9232f14))
- feat(code): wait in the open session and carry on when the allowance resets (FOL-252) ([8a7347d](https://github.com/foldrun-io/foldrun-cli/commit/8a7347d))

## [30.6.0] — 2026-11-24

### New in the public API

- `foldrun sessions search`
- the `--here` flag
- the `--session` flag

- feat(code): take a cloud patch file by file — f at the apply question (FOL-251) ([9ccdfdc](https://github.com/foldrun-io/foldrun-cli/commit/9ccdfdc))
- feat(code): /search, /rename and foldrun sessions search — find a conversation by what was said in it (FOL-250) ([5537e28](https://github.com/foldrun-io/foldrun-cli/commit/5537e28))
- feat(code): /cost explain and foldrun usage --session — where a session's spend went (FOL-249) ([1a60310](https://github.com/foldrun-io/foldrun-cli/commit/1a60310))

## [30.5.0] — 2026-11-24

- feat(code): /thinking, and commands kept for a folder (f at a question) ([9576aae](https://github.com/foldrun-io/foldrun-cli/commit/9576aae))

### deps

- @foldrun/core ^27.2.0 ([7bc52f5](https://github.com/foldrun-io/foldrun-cli/commit/7bc52f5))

## [30.4.0] — 2026-11-24

- feat(code): queue a message for after the turn — Tab while a turn runs, /queue ([3b739da](https://github.com/foldrun-io/foldrun-cli/commit/3b739da))

## [30.3.0] — 2026-11-24

### New in the public API

- the `--local-only` flag
- the `--no-sandbox` flag

- feat(code): three places to work — this computer only, this computer with cloud agents, the cloud ([eeb0828](https://github.com/foldrun-io/foldrun-cli/commit/eeb0828))
- feat(code): the agent's commands on this computer run in a sandbox, as Claude Code's do (FOL-214, part 2) ([c8b4774](https://github.com/foldrun-io/foldrun-cli/commit/c8b4774))

## [30.2.1] — 2026-11-24

- fix(code): the agent answers in the language the person wrote in, here and in the cloud ([0d2ca29](https://github.com/foldrun-io/foldrun-cli/commit/0d2ca29))

### deps

- @foldrun/core ^27.1.1 ([906ee74](https://github.com/foldrun-io/foldrun-cli/commit/906ee74))

## [30.2.0] — 2026-11-23

- feat(code): MCP servers, sub-agents here and in the cloud, a todo list, added folders ([6193bcf](https://github.com/foldrun-io/foldrun-cli/commit/6193bcf))
- feat(code): /rewind takes back the agent's Write and Edit; /goal --check takes the person's command's word ([4703516](https://github.com/foldrun-io/foldrun-cli/commit/4703516))
- feat(code): commands that only look run without a question; /resume, /doctor; a goal is checked a second time ([8b65597](https://github.com/foldrun-io/foldrun-cli/commit/8b65597))
- fix(models): with own keys off, a no-plan account is told it needs a plan, not an API key ([5e44984](https://github.com/foldrun-io/foldrun-cli/commit/5e44984))
- feat(code): /goal, /plan, /compact, /context, /usage; a turn's tokens say how much was cached ([313a3dd](https://github.com/foldrun-io/foldrun-cli/commit/313a3dd))

### docs

- sync api.md from foldrun-docs ab66ca9 ([28d7ee0](https://github.com/foldrun-io/foldrun-cli/commit/28d7ee0))

## [30.1.0] — 2026-11-23

- feat(code): the agent knows the folder and foldrun; / shows the commands; one session moves between this computer and the cloud; sessions message each other ([e21d298](https://github.com/foldrun-io/foldrun-cli/commit/e21d298))

## [30.0.0] — 2026-11-23

### Breaking changes

- a signed-in machine's local runs, evals and probes now (daa7c22)
- the CLI now runs on @foldrun/core 27.0.0, a new major. (64ef8ea)

### New in the public API

- the `--own-key` flag

- test(run-door): its own fake Messages API, not another test file's ([61f5467](https://github.com/foldrun-io/foldrun-cli/commit/61f5467))
- feat(run)!: a signed-in account's local runs go through its platform's model door ([daa7c22](https://github.com/foldrun-io/foldrun-cli/commit/daa7c22))

### deps

- @foldrun/core ^27.0.0 ([64ef8ea](https://github.com/foldrun-io/foldrun-cli/commit/64ef8ea))

## [29.1.0] — 2026-11-23

- feat(billing): the subscription view, billing extra-usage, and what to do about each refusal code (FOL-235) ([6dfce58](https://github.com/foldrun-io/foldrun-cli/commit/6dfce58))

## [29.0.1] — 2026-11-23

### docs

- bundle foldrun-docs main, not the held subscription branch ([f93e282](https://github.com/foldrun-io/foldrun-cli/commit/f93e282))

## [29.0.0] — 2026-11-23

### Breaking changes

- the CLI now runs on @foldrun/core 26.0.0, a new major. (05c3bf5)

- feat(code): /model lists every model behind foldrun's proxy ([f53d562](https://github.com/foldrun-io/foldrun-cli/commit/f53d562))

### deps

- @foldrun/core ^26.0.0 ([05c3bf5](https://github.com/foldrun-io/foldrun-cli/commit/05c3bf5))

## [28.2.1] — 2026-11-23

### deps

- @foldrun/core ^25.1.0 ([4f3ea1b](https://github.com/foldrun-io/foldrun-cli/commit/4f3ea1b))

## [28.2.0] — 2026-11-23

- feat(billing): a refused billing change opens the Billing page ([dc0de42](https://github.com/foldrun-io/foldrun-cli/commit/dc0de42))

## [28.1.0] — 2026-11-23

### New in the public API

- `foldrun billing pay-as-you-go on`
- the `--no-limit` flag

- feat(billing): foldrun billing plan pro|max and pay-as-you-go ([24b4836](https://github.com/foldrun-io/foldrun-cli/commit/24b4836))

### deps

- @foldrun/core ^25.0.1 ([0bfca92](https://github.com/foldrun-io/foldrun-cli/commit/0bfca92))

## [28.0.0] — 2026-11-23

### Breaking changes

- the CLI now runs on @foldrun/core 25.0.0, a new major. (7feafe3)
- the CLI calls /v1/... only, so it needs a platform on the (e96e882)

- feat(cli)!: every call is /v1/<route>; the per-profile path plan is gone ([e96e882](https://github.com/foldrun-io/foldrun-cli/commit/e96e882))

### chore

- old dev names out of comments and tests; docs synced ([af96c55](https://github.com/foldrun-io/foldrun-cli/commit/af96c55))

### deps

- @foldrun/core ^25.0.0 ([7feafe3](https://github.com/foldrun-io/foldrun-cli/commit/7feafe3))

### docs

- sync (Stripe's webhook on the API host) ([e13c4cb](https://github.com/foldrun-io/foldrun-cli/commit/e13c4cb))

## [27.10.1] — 2026-11-23

- fix(cli): keep the run stream's literal URL for the coverage scan ([81d48c6](https://github.com/foldrun-io/foldrun-cli/commit/81d48c6))

## [27.10.0] — 2026-11-23

- feat(cli): call the platform under /v1 where the API address serves it ([f62ab02](https://github.com/foldrun-io/foldrun-cli/commit/f62ab02))
- fix(code): a kept model key goes to the platform's models address now, not the one it was made at ([e1ab0ad](https://github.com/foldrun-io/foldrun-cli/commit/e1ab0ad))

### deps

- @foldrun/core ^24.13.0 ([fa1c372](https://github.com/foldrun-io/foldrun-cli/commit/fa1c372))

### docs

- account model key may be a Claude subscription token ([fee7794](https://github.com/foldrun-io/foldrun-cli/commit/fee7794))

## [27.9.0] — 2026-11-22

- feat(account): account model says when own model keys are off on the platform, and offers no own key ([d039869](https://github.com/foldrun-io/foldrun-cli/commit/d039869))

### docs

- sync — one API, Anthropic's error body from API 2026-11-22 ([e6d7f4d](https://github.com/foldrun-io/foldrun-cli/commit/e6d7f4d))

## [27.8.0] — 2026-11-22

### New in the public API

- `foldrun keys create ci`
- the `--model-access` flag

- fix(code): the sign-in key's kind is in its JSDoc type — the dev pipeline's CLI typecheck refused d75bea7 ([253b94d](https://github.com/foldrun-io/foldrun-cli/commit/253b94d))
- feat(code): one key — the sign-in is the model key when it has model access ([d75bea7](https://github.com/foldrun-io/foldrun-cli/commit/d75bea7))

## [27.7.2] — 2026-11-22

### deps

- @foldrun/core ^24.12.0 ([bebef2b](https://github.com/foldrun-io/foldrun-cli/commit/bebef2b))

### docs

- sync budgets-and-billing from foldrun-docs (warm build disk + billing) ([8f09687](https://github.com/foldrun-io/foldrun-cli/commit/8f09687))

## [27.7.1] — 2026-11-22

### deps

- @foldrun/core ^24.11.0 ([0a8c319](https://github.com/foldrun-io/foldrun-cli/commit/0a8c319))

## [27.7.0] — 2026-11-22

- feat(code): the folder is shown, and asked about, before it goes to the cloud (FOL-212) ([56f7745](https://github.com/foldrun-io/foldrun-cli/commit/56f7745))
- feat(code): Enter sends a message into a running local turn (FOL-213) ([536d762](https://github.com/foldrun-io/foldrun-cli/commit/536d762))

### deps

- @foldrun/core ^24.10.0 ([b63fca4](https://github.com/foldrun-io/foldrun-cli/commit/b63fca4))
- @foldrun/core ^24.9.1 ([0b105ae](https://github.com/foldrun-io/foldrun-cli/commit/0b105ae))
- @foldrun/core ^24.9.0 ([2f3e04b](https://github.com/foldrun-io/foldrun-cli/commit/2f3e04b))

## [27.6.0] — 2026-11-22

- chore(lint): drop unused parameters ([9257cbc](https://github.com/foldrun-io/foldrun-cli/commit/9257cbc))
- feat(code): --local keeps the compacted conversation (FOL-213) ([15b30a5](https://github.com/foldrun-io/foldrun-cli/commit/15b30a5))

### deps

- @foldrun/core ^24.8.1 ([8894d64](https://github.com/foldrun-io/foldrun-cli/commit/8894d64))

## [27.5.1] — 2026-11-21

- fix(code): a turn that did not finish shows why and keeps its own words (FOL-211) ([3743b1f](https://github.com/foldrun-io/foldrun-cli/commit/3743b1f))

### deps

- @foldrun/core ^24.8.0 ([e936970](https://github.com/foldrun-io/foldrun-cli/commit/e936970))

## [27.5.0] — 2026-11-21

- feat(login): calls go to the platform's API address, pages stay on the dashboard ([351da94](https://github.com/foldrun-io/foldrun-cli/commit/351da94))
- revert(keys): no OpenAI-format lines after keys create --gateway ([b72662e](https://github.com/foldrun-io/foldrun-cli/commit/b72662e))
- feat(keys): keys create --gateway prints the OpenAI-format setup too ([19b2804](https://github.com/foldrun-io/foldrun-cli/commit/19b2804))

### docs

- sync api-usage (gateway key's place) ([28a49a0](https://github.com/foldrun-io/foldrun-cli/commit/28a49a0))

## [27.4.6] — 2026-11-21

### deps

- @foldrun/core ^24.7.2 ([c1ce710](https://github.com/foldrun-io/foldrun-cli/commit/c1ce710))

## [27.4.5] — 2026-11-20

### docs

- sync self-hosting (stable after production, old images removed) ([8083dc0](https://github.com/foldrun-io/foldrun-cli/commit/8083dc0))

## [27.4.4] — 2026-11-20

### deps

- @foldrun/core ^24.7.1 ([0d0486f](https://github.com/foldrun-io/foldrun-cli/commit/0d0486f))

## [27.4.3] — 2026-11-20

- fix(cli): each command's --help lists --to, --task and connect's --provider; every docs example is checked against the help ([e0ac796](https://github.com/foldrun-io/foldrun-cli/commit/e0ac796))

## [27.4.2] — 2026-11-20

- fix(cli): invoke's bare --to check reads as a value check, not a switch (BOOLEAN_FLAGS test) ([45bca46](https://github.com/foldrun-io/foldrun-cli/commit/45bca46))
- fix(cli): invoke refuses a bare --to and names the folder's projects when it asks ([877b312](https://github.com/foldrun-io/foldrun-cli/commit/877b312))

## [27.4.1] — 2026-11-20

- fix(cli): `update --help` shows help instead of updating; no background update on any help ([bf443b3](https://github.com/foldrun-io/foldrun-cli/commit/bf443b3))

## [27.4.0] — 2026-11-20

### New in the public API

- the `--wallet` flag

- feat(keys): account keys — keys create --account/--wallet, keys set --wallet; foldrun code makes one (FOL-208) ([b7fbb15](https://github.com/foldrun-io/foldrun-cli/commit/b7fbb15))

## [27.3.0] — 2026-11-20

- feat(code): local sessions are paid by the foldrun plan first, on foldrun's tiers (FOL-208) ([a3e52b8](https://github.com/foldrun-io/foldrun-cli/commit/a3e52b8))

## [27.2.0] — 2026-11-20

### New in the public API

- `foldrun update`

- feat(cli): keeps itself current — foldrun update, a staged release beside the installed one ([eb77514](https://github.com/foldrun-io/foldrun-cli/commit/eb77514))
- test(code): answer the local engine's questions a moment after they print ([97a9ede](https://github.com/foldrun-io/foldrun-cli/commit/97a9ede))
- fix(code): a 402 names the billing page that exists, not a Settings tab ([667752b](https://github.com/foldrun-io/foldrun-cli/commit/667752b))

## [27.1.0] — 2026-11-19

- feat(code): every session asks where it works; exit or quit leaves, as in Claude Code ([49f83d8](https://github.com/foldrun-io/foldrun-cli/commit/49f83d8))

## [27.0.0] — 2026-11-19

### Breaking changes

- `foldrun code --engine claude` is refused, and a folder (fc354a8)

- feat(code)!: foldrun's own agent is the only engine on this computer; Claude Code is gone ([fc354a8](https://github.com/foldrun-io/foldrun-cli/commit/fc354a8))

## [26.20.0] — 2026-11-19

- feat(code): cloud agents from this computer; the turn line names the foldrun plan ([4194210](https://github.com/foldrun-io/foldrun-cli/commit/4194210))

## [26.19.0] — 2026-11-19

- feat(code): on this computer, choose the engine — Claude Code or the foldrun engine ([77d463a](https://github.com/foldrun-io/foldrun-cli/commit/77d463a))

## [26.18.0] — 2026-11-19

### New in the public API

- the `--cloud` flag

- feat(code): on this computer or in the cloud — asked once per folder; local runs Claude Code on your own Claude sign-in ([647d023](https://github.com/foldrun-io/foldrun-cli/commit/647d023))

## [26.17.1] — 2026-11-19

### deps

- @foldrun/core ^24.5.0 ([d50e713](https://github.com/foldrun-io/foldrun-cli/commit/d50e713))

## [26.17.0] — 2026-11-19

- feat(code): the prompt is the project's name and ❯, not "you ›" ([e272fc5](https://github.com/foldrun-io/foldrun-cli/commit/e272fc5))

## [26.16.0] — 2026-11-19

- feat(code): colour — a framed header, a brand sweep, a colour per kind of thing ([0fac278](https://github.com/foldrun-io/foldrun-cli/commit/0fac278))

## [26.15.1] — 2026-11-19

### deps

- @foldrun/core ^24.4.2 ([0f71db2](https://github.com/foldrun-io/foldrun-cli/commit/0f71db2))

## [26.15.0] — 2026-11-19

- feat(code): /model is a picker; the reply is drawn for the terminal ([c63ccc3](https://github.com/foldrun-io/foldrun-cli/commit/c63ccc3))

## [26.14.1] — 2026-11-19

### test

- two timing tests that failed on a busy machine measure what they mean ([abd6ac0](https://github.com/foldrun-io/foldrun-cli/commit/abd6ac0))

## [26.14.0] — 2026-11-19

- feat(code): type your next message while a turn runs — and it never answers 'apply it?' ([b683ab6](https://github.com/foldrun-io/foldrun-cli/commit/b683ab6))

## [26.13.0] — 2026-11-19

- feat(code): Ctrl-R searches what you typed before ([f3d96c6](https://github.com/foldrun-io/foldrun-cli/commit/f3d96c6))
- feat(code): say once how to see file names and commands, and what that keeps ([082bf84](https://github.com/foldrun-io/foldrun-cli/commit/082bf84))

## [26.12.1] — 2026-11-19

### deps

- @foldrun/core ^24.4.1 ([b64e147](https://github.com/foldrun-io/foldrun-cli/commit/b64e147))

## [26.12.0] — 2026-11-19

- feat(code): /model — the agent's model, and change it from the session ([487c13f](https://github.com/foldrun-io/foldrun-cli/commit/487c13f))
- fix(code): the working line and line editing on a real terminal; bracketed paste ([dc4f95a](https://github.com/foldrun-io/foldrun-cli/commit/dc4f95a))

### docs

- sync (code patch leaves out tool caches) ([d7d23e8](https://github.com/foldrun-io/foldrun-cli/commit/d7d23e8))

## [26.11.1] — 2026-11-19

- fix(code): what a live turn on staging showed — failed tools, tool names, binary diffs ([146810a](https://github.com/foldrun-io/foldrun-cli/commit/146810a))

## [26.11.0] — 2026-11-19

### New in the public API

- the `--continue` flag
- the `--no-beep` flag

- feat(code): a session that is easy to work in, and says what is going on ([841443e](https://github.com/foldrun-io/foldrun-cli/commit/841443e))

## [26.10.1] — 2026-11-19

### deps

- @foldrun/core ^24.4.0 ([898ae65](https://github.com/foldrun-io/foldrun-cli/commit/898ae65))

## [26.10.0] — 2026-11-19

### New in the public API

- `foldrun sessions send`
- `foldrun sessions messages`
- the `--include-messages` flag
- the `--waiting` flag

- feat(code): /send and /messages; foldrun sessions send|messages ([972b61b](https://github.com/foldrun-io/foldrun-cli/commit/972b61b))

## [26.9.0] — 2026-11-18

- feat(cli): foldrun code shows the session (turns, spend, model, context) and survives a dropped connection ([bd98b8b](https://github.com/foldrun-io/foldrun-cli/commit/bd98b8b))
- fix(cli): foldrun code prints the reply once when an error or sub-agent event follows it ([fad435a](https://github.com/foldrun-io/foldrun-cli/commit/fad435a))
- fix(cli): foldrun code no longer shows the limits setup note as a refusal ([ed79210](https://github.com/foldrun-io/foldrun-cli/commit/ed79210))

## [26.8.0] — 2026-11-18

### New in the public API

- the `--verbose` flag

- fix(cli): foldrun code shows the work, not the platform's setup notes, and the reply once ([2d53a71](https://github.com/foldrun-io/foldrun-cli/commit/2d53a71))

### deps

- @foldrun/core ^24.3.1 ([2ce3a8b](https://github.com/foldrun-io/foldrun-cli/commit/2ce3a8b))

## [26.7.1] — 2026-11-18

- fix(cli): two foldrun commands at once no longer undo each other's sign-in changes ([2d62bf5](https://github.com/foldrun-io/foldrun-cli/commit/2d62bf5))

## [26.7.0] — 2026-11-18

### New in the public API

- `foldrun workspaces use`

- feat(cli): foldrun workspaces use <name> — a default project for commands that name none ([64fe960](https://github.com/foldrun-io/foldrun-cli/commit/64fe960))

## [26.6.2] — 2026-11-18

- test(cli): assistant leaves with 0 on Ctrl-D at a later prompt, on a real terminal ([ce77744](https://github.com/foldrun-io/foldrun-cli/commit/ce77744))

## [26.6.1] — 2026-11-18

- fix(cli): foldrun code's live view — tool summaries, one reply, no terminal control ([f7a0b06](https://github.com/foldrun-io/foldrun-cli/commit/f7a0b06))

## [26.6.0] — 2026-11-18

### New in the public API

- `foldrun code`
- the `--snapshot` flag
- the `--apply` flag
- the `--dir` flag

- fix(cli): live runs show every step again; foldrun code makes a missing project ([355ed59](https://github.com/foldrun-io/foldrun-cli/commit/355ed59))
- fix(code): harden applying a run's patch, and Ctrl-C in foldrun code (Codex review) ([e883d92](https://github.com/foldrun-io/foldrun-cli/commit/e883d92))
- feat(code): foldrun code — code with an agent in a sandbox, apply its patch ([48e1da2](https://github.com/foldrun-io/foldrun-cli/commit/48e1da2))

## [26.5.2] — 2026-11-17

- chore(hooks): pre-push links console/node_modules into the worktree it checks ([630c1f1](https://github.com/foldrun-io/foldrun-cli/commit/630c1f1))

### deps

- @foldrun/core ^24.3.0 ([a5c546c](https://github.com/foldrun-io/foldrun-cli/commit/a5c546c))

### docs

- sync api.md from foldrun-docs ([ed637fd](https://github.com/foldrun-io/foldrun-cli/commit/ed637fd))

## [26.5.1] — 2026-11-17

### docs

- sync runs.md — the end customer's id is kept inside foldrun ([00e4ad7](https://github.com/foldrun-io/foldrun-cli/commit/00e4ad7))

## [26.5.0] — 2026-11-17

### perf

- read a project's files, library and status together ([6355296](https://github.com/foldrun-io/foldrun-cli/commit/6355296))

## [26.4.0] — 2026-11-17

- feat(keys): foldrun keys delete <id> ([19d8c35](https://github.com/foldrun-io/foldrun-cli/commit/19d8c35))

### docs

- sync api-usage (Idempotency-Key with ?wait, 503) ([f5f5bfb](https://github.com/foldrun-io/foldrun-cli/commit/f5f5bfb))

## [26.3.6] — 2026-11-17

### deps

- @foldrun/core ^24.2.3 ([971e350](https://github.com/foldrun-io/foldrun-cli/commit/971e350))

## [26.3.5] — 2026-11-17

### fix

- CLI help and messages say "project" ([b2f2ed3](https://github.com/foldrun-io/foldrun-cli/commit/b2f2ed3))

### test

- the remote check reads core's "project" wording as well as the old one ([ddd0857](https://github.com/foldrun-io/foldrun-cli/commit/ddd0857))

## [26.3.4] — 2026-11-17

### deps

- @foldrun/core ^24.2.2 ([0c4df64](https://github.com/foldrun-io/foldrun-cli/commit/0c4df64))

## [26.3.3] — 2026-11-16

- test(browser): type the screenshot results so the typecheck passes ([dc25f80](https://github.com/foldrun-io/foldrun-cli/commit/dc25f80))
- fix(browser): screenshot takes the viewport unless full_page; refuse one too big to send ([e2ea8d6](https://github.com/foldrun-io/foldrun-cli/commit/e2ea8d6))
- fix(browser): a closed window is closed even while Chrome still runs (macOS) ([b7052e6](https://github.com/foldrun-io/foldrun-cli/commit/b7052e6))

## [26.3.2] — 2026-11-16

- fix(browser): reset signals only the Chrome it checked, re-asking before each signal ([cbbd689](https://github.com/foldrun-io/foldrun-cli/commit/cbbd689))

## [26.3.1] — 2026-11-16

- fix(browser): a stale live record is no running Chrome — reset never stops another program ([151ae1d](https://github.com/foldrun-io/foldrun-cli/commit/151ae1d))
- fix(browser): reset stops Chrome before removing its profile; calls load setup's Playwright ([871365f](https://github.com/foldrun-io/foldrun-cli/commit/871365f))

## [26.3.0] — 2026-11-16

### New in the public API

- `foldrun browser`
- the `--scope` flag

- ci(security): ask the registry again when it leaves out a signing key ([1058978](https://github.com/foldrun-io/foldrun-cli/commit/1058978))
- fix(keys): keys create --to scopes the key to that workspace; an unscoped answer is revoked, never shown ([d372d77](https://github.com/foldrun-io/foldrun-cli/commit/d372d77))
- feat(browser): `foldrun browser` — a real Chrome on this computer for an AI app ([1ec42a0](https://github.com/foldrun-io/foldrun-cli/commit/1ec42a0))

### deps

- @foldrun/core ^24.2.1 ([56b0673](https://github.com/foldrun-io/foldrun-cli/commit/56b0673))
- @foldrun/core ^24.2.0 ([82f59a4](https://github.com/foldrun-io/foldrun-cli/commit/82f59a4))

## [26.2.2] — 2026-11-16

### deps

- @foldrun/core ^24.1.1 ([096adca](https://github.com/foldrun-io/foldrun-cli/commit/096adca))

## [26.2.1] — 2026-11-15

### deps

- @foldrun/core ^24.1.0 ([3465ec0](https://github.com/foldrun-io/foldrun-cli/commit/3465ec0))

## [26.2.0] — 2026-11-15

- feat(account model): show when the account runs on its Claude subscription ([52e5a22](https://github.com/foldrun-io/foldrun-cli/commit/52e5a22))

## [26.1.0] — 2026-11-15

- feat(account): foldrun account beta [on|off] — beta features first ([11eb176](https://github.com/foldrun-io/foldrun-cli/commit/11eb176))

### docs

- sync from foldrun-docs (beta features, account beta) ([7b8b497](https://github.com/foldrun-io/foldrun-cli/commit/7b8b497))

## [26.0.0] — 2026-11-15

### Breaking changes

- the CLI now runs on @foldrun/core 24.0.0, a new major. (8f5679f)

### deps

- @foldrun/core ^24.0.0 ([8f5679f](https://github.com/foldrun-io/foldrun-cli/commit/8f5679f))

## [25.2.5] — 2026-11-15

### deps

- @foldrun/core ^23.4.0 ([437377b](https://github.com/foldrun-io/foldrun-cli/commit/437377b))

## [25.2.4] — 2026-11-15

### deps

- @foldrun/core ^23.3.0 ([a61a72f](https://github.com/foldrun-io/foldrun-cli/commit/a61a72f))
- @foldrun/core ^23.2.0 ([3ac23bb](https://github.com/foldrun-io/foldrun-cli/commit/3ac23bb))

## [25.2.3] — 2026-11-15

### deps

- @foldrun/core ^23.1.3 ([f6eecd9](https://github.com/foldrun-io/foldrun-cli/commit/f6eecd9))

## [25.2.2] — 2026-11-15

### deps

- @foldrun/core ^23.1.2 ([7a3b177](https://github.com/foldrun-io/foldrun-cli/commit/7a3b177))

## [25.2.1] — 2026-11-14

### deps

- @foldrun/core ^23.1.0 ([247a662](https://github.com/foldrun-io/foldrun-cli/commit/247a662))

## [25.2.0] — 2026-11-14

### New in the public API

- `foldrun usage meters`
- `foldrun usage rates`

- feat(usage): foldrun usage meters — the period's meters, credit pots and tokens by model (FOL-125) ([63e3dbf](https://github.com/foldrun-io/foldrun-cli/commit/63e3dbf))

## [25.1.3] — 2026-11-13

- build(deps): Bump @hono/node-server from 2.1.5 to 2.1.8 (#156) ([9c81ab2](https://github.com/foldrun-io/foldrun-cli/commit/9c81ab2))
- build(deps): Bump hono from 4.13.13 to 4.13.18 (#158) ([1706197](https://github.com/foldrun-io/foldrun-cli/commit/1706197))

## [25.1.2] — 2026-11-13

### deps

- @foldrun/core ^23.0.4 ([cbf0f7f](https://github.com/foldrun-io/foldrun-cli/commit/cbf0f7f))

## [25.1.1] — 2026-11-13

### deps

- @foldrun/core ^23.0.3 ([3d66589](https://github.com/foldrun-io/foldrun-cli/commit/3d66589))

## [25.1.0] — 2026-11-13

- feat(keys): keys create --gateway --login --plan pro|max (FOL-173) ([2323306](https://github.com/foldrun-io/foldrun-cli/commit/2323306))

## [25.0.2] — 2026-11-13

- fix(keys): a login gateway key is described as the account's plan, not billed per call (FOL-173) ([ad079fa](https://github.com/foldrun-io/foldrun-cli/commit/ad079fa))

## [25.0.1] — 2026-11-13

### deps

- @foldrun/core ^23.0.2 ([d383df5](https://github.com/foldrun-io/foldrun-cli/commit/d383df5))

## [25.0.0] — 2026-11-13

### Breaking changes

- the CLI now runs on @foldrun/core 23.0.1, a new major. (af7cec2)

### deps

- @foldrun/core ^23.0.1 ([af7cec2](https://github.com/foldrun-io/foldrun-cli/commit/af7cec2))

## [24.0.5] — 2026-11-13

### docs

- gallery skills listed without cloudhost-deploy ([372273c](https://github.com/foldrun-io/foldrun-cli/commit/372273c))

## [24.0.4] — 2026-11-13

### docs

- sync — default step limits (calls 1000, repeat 25) ([016f6b2](https://github.com/foldrun-io/foldrun-cli/commit/016f6b2))

## [24.0.3] — 2026-11-13

### deps

- @foldrun/core ^22.4.0 ([807cc7d](https://github.com/foldrun-io/foldrun-cli/commit/807cc7d))

## [24.0.2] — 2026-11-13

### deps

- @foldrun/core ^22.3.0 ([cd4ef9b](https://github.com/foldrun-io/foldrun-cli/commit/cd4ef9b))

## [24.0.1] — 2026-11-13

### deps

- @foldrun/core ^22.2.0 ([931c90f](https://github.com/foldrun-io/foldrun-cli/commit/931c90f))
- @foldrun/core ^22.1.0 ([5fd407c](https://github.com/foldrun-io/foldrun-cli/commit/5fd407c))

## [24.0.0] — 2026-11-13

### Breaking changes

- the CLI now runs on @foldrun/core 22.0.0, a new major. (2f26b6a)

### deps

- @foldrun/core ^22.0.0 ([2f26b6a](https://github.com/foldrun-io/foldrun-cli/commit/2f26b6a))

### feat

- gallery tools docs and video, gallery skills, in check and gallery ([7e6601a](https://github.com/foldrun-io/foldrun-cli/commit/7e6601a))

## [23.0.2] — 2026-11-13

### deps

- @foldrun/core ^21.2.0 ([e61a38f](https://github.com/foldrun-io/foldrun-cli/commit/e61a38f))

## [23.0.1] — 2026-11-12

### deps

- @foldrun/core ^21.1.0 ([9d73022](https://github.com/foldrun-io/foldrun-cli/commit/9d73022))

## [23.0.0] — 2026-11-12

### Breaking changes

- the CLI now runs on @foldrun/core 21.0.0, a new major. (7da94b8)

### deps

- @foldrun/core ^21.0.0 ([7da94b8](https://github.com/foldrun-io/foldrun-cli/commit/7da94b8))

## [22.0.2] — 2026-11-12

### deps

- @foldrun/core ^20.3.0 ([86899b9](https://github.com/foldrun-io/foldrun-cli/commit/86899b9))

## [22.0.1] — 2026-11-12

### deps

- @foldrun/core ^20.2.0 ([851736d](https://github.com/foldrun-io/foldrun-cli/commit/851736d))
- @foldrun/core ^20.1.0 ([736453f](https://github.com/foldrun-io/foldrun-cli/commit/736453f))

## [22.0.0] — 2026-11-12

### Breaking changes

- the CLI now runs on @foldrun/core 20.0.0, a new major. (44df43c)

### New in the public API

- `foldrun storage text`
- `foldrun text`
- the `--no-write` flag
- the `--ocr` flag

- feat(cli): `foldrun text <file>` and `foldrun storage text <path>` — files to text ([c96c91c](https://github.com/foldrun-io/foldrun-cli/commit/c96c91c))

### deps

- @foldrun/core ^20.0.0 ([44df43c](https://github.com/foldrun-io/foldrun-cli/commit/44df43c))

## [21.3.1] — 2026-11-11

### deps

- @foldrun/core ^19.3.0 ([ebf3edb](https://github.com/foldrun-io/foldrun-cli/commit/ebf3edb))

## [21.3.0] — 2026-11-11

### New in the public API

- the `--require-customer` flag
- the `--max-open-runs` flag
- the `--daily-model-usd` flag

- feat(cli): keys create --require-customer, keys set <id> --customer required|optional (FOL-168) ([8da017c](https://github.com/foldrun-io/foldrun-cli/commit/8da017c))
- feat(cli): customers usage, and --max-open-runs / --daily-model-usd on customers limits (FOL-168 phase 2) ([b8396e3](https://github.com/foldrun-io/foldrun-cli/commit/b8396e3))

### test

- the --all help line names runs first now — match secrets workspaces anywhere on it ([7a04911](https://github.com/foldrun-io/foldrun-cli/commit/7a04911))

## [21.2.1] — 2026-11-11

### deps

- @foldrun/core ^19.2.0 ([a83c579](https://github.com/foldrun-io/foldrun-cli/commit/a83c579))

## [21.2.0] — 2026-11-11

### New in the public API

- `foldrun talk`
- the `--lang` flag
- the `--silence` flag
- the `--mic` flag
- the `--plain` flag

- feat(cli): foldrun talk, and Claude Code's /talk — speak a prompt, foldrun transcribes it ([75df97c](https://github.com/foldrun-io/foldrun-cli/commit/75df97c))

### deps

- @foldrun/core ^19.1.0 ([0179345](https://github.com/foldrun-io/foldrun-cli/commit/0179345))

## [21.1.1] — 2026-11-11

### docs

- say which model sees run images, and that audio never reaches one ([1f6b156](https://github.com/foldrun-io/foldrun-cli/commit/1f6b156))

## [21.1.0] — 2026-11-11

### New in the public API

- `foldrun customers`
- the `--starts-per-minute` flag
- the `--gateway-rpm` flag
- the `--gateway-concurrency` flag
- the `--customer` flag

- feat(cli): foldrun customers, and --customer on invoke, agent run and runs (FOL-168) ([2cedd9b](https://github.com/foldrun-io/foldrun-cli/commit/2cedd9b))

## [21.0.0] — 2026-11-11

### Breaking changes

- the CLI now runs on @foldrun/core 19.0.0, a new major. (351159d)

### deps

- @foldrun/core ^19.0.0 ([351159d](https://github.com/foldrun-io/foldrun-cli/commit/351159d))

## [20.11.0] — 2026-11-11

### New in the public API

- `foldrun gateway status-line`
- the `--cache` flag

- feat(cli): --file hands a run files — storage paths, or ./local uploaded first (FOL-163) ([fd6018e](https://github.com/foldrun-io/foldrun-cli/commit/fd6018e))
- feat(cli): gateway status-line — a gateway key's spend in Claude Code's status line ([5b28040](https://github.com/foldrun-io/foldrun-cli/commit/5b28040))

## [20.10.0] — 2026-11-11

- feat(cli): --context on invoke, agent run and runs (FOL-162) ([81eae8f](https://github.com/foldrun-io/foldrun-cli/commit/81eae8f))

### deps

- @foldrun/core ^18.5.0 ([5fc8ce1](https://github.com/foldrun-io/foldrun-cli/commit/5fc8ce1))

## [20.9.5] — 2026-11-11

### docs

- sync secrets.md (MCP anchor fix) ([432d9f6](https://github.com/foldrun-io/foldrun-cli/commit/432d9f6))
- sync providers.md (Persian results after the prompt fix) ([0156a7a](https://github.com/foldrun-io/foldrun-cli/commit/0156a7a))

## [20.9.4] — 2026-11-11

### deps

- @foldrun/core ^18.4.0 ([037f92e](https://github.com/foldrun-io/foldrun-cli/commit/037f92e))

## [20.9.3] — 2026-11-11

### docs

- sync providers.md (Persian by tier) ([dd7d45b](https://github.com/foldrun-io/foldrun-cli/commit/dd7d45b))
- sync secrets.md, tools.md (MCP secrets) ([240b42b](https://github.com/foldrun-io/foldrun-cli/commit/240b42b))

## [20.9.2] — 2026-11-11

### docs

- sync notifications.md (asking) ([1e2e5ad](https://github.com/foldrun-io/foldrun-cli/commit/1e2e5ad))

## [20.9.1] — 2026-11-11

### docs

- sync api.md (stream deltas) ([bdd4772](https://github.com/foldrun-io/foldrun-cli/commit/bdd4772))

## [20.9.0] — 2026-11-11

- feat(report): a run's money — charged once settled, its estimate until then (FOL-157) ([5bbee70](https://github.com/foldrun-io/foldrun-cli/commit/5bbee70))

## [20.8.1] — 2026-11-11

### deps

- @foldrun/core ^18.3.2 ([b4115b0](https://github.com/foldrun-io/foldrun-cli/commit/b4115b0))

## [20.8.0] — 2026-11-11

- feat(account): deploy sends the account's own AGENTS.md, pull fetches it (GET/PUT /v1/account/agents-md) ([0da23ee](https://github.com/foldrun-io/foldrun-cli/commit/0da23ee))

### docs

- sync checks.md (bidi marks) ([b4da4f8](https://github.com/foldrun-io/foldrun-cli/commit/b4da4f8))

## [20.7.2] — 2026-11-11

### deps

- @foldrun/core ^18.3.1 ([8127808](https://github.com/foldrun-io/foldrun-cli/commit/8127808))

### docs

- sync checks.md (joiners) ([099af43](https://github.com/foldrun-io/foldrun-cli/commit/099af43))

## [20.7.1] — 2026-11-10

- build(deps): Bump softprops/action-gh-release (#121) ([aefc1b7](https://github.com/foldrun-io/foldrun-cli/commit/aefc1b7))

### deps

- @foldrun/core ^18.3.0 ([2881564](https://github.com/foldrun-io/foldrun-cli/commit/2881564))

## [20.7.0] — 2026-11-10

### New in the public API

- `foldrun keys create laptop`
- the `--claude-code` flag

- fix(keys): --claude-code's settings helpers typecheck (JSDoc types for the values that start null) ([e6150f5](https://github.com/foldrun-io/foldrun-cli/commit/e6150f5))
- feat(keys): keys create --gateway --claude-code writes the key into Claude Code's settings ([dd5a41e](https://github.com/foldrun-io/foldrun-cli/commit/dd5a41e))

### docs

- sync (claude-code page removed from the public docs) ([3326dcb](https://github.com/foldrun-io/foldrun-cli/commit/3326dcb))

### test+docs

- key fixtures by kind (fr_api_/fr_a2a_), api/checks/mcp/a2a docs synced (FOL-154) ([568b2c0](https://github.com/foldrun-io/foldrun-cli/commit/568b2c0))

## [20.6.0] — 2026-11-10

### New in the public API

- `foldrun snapshot push`

- feat(snapshot): foldrun snapshot push — send a git folder for an agent to work on (Part B3) ([62010bf](https://github.com/foldrun-io/foldrun-cli/commit/62010bf))

### docs

- sync api.md (agent run snapshot) ([8c509ec](https://github.com/foldrun-io/foldrun-cli/commit/8c509ec))

## [20.5.3] — 2026-11-10

### deps

- @foldrun/core ^18.2.0 ([ff9065f](https://github.com/foldrun-io/foldrun-cli/commit/ff9065f))

### docs

- sync api.md (snapshots route) ([ccabeab](https://github.com/foldrun-io/foldrun-cli/commit/ccabeab))

## [20.5.2] — 2026-11-10

### docs

- sync (MCP run_agent and list_agents) ([adb202b](https://github.com/foldrun-io/foldrun-cli/commit/adb202b))

## [20.5.1] — 2026-11-10

### deps

- @foldrun/core ^18.1.0 ([8e783a2](https://github.com/foldrun-io/foldrun-cli/commit/8e783a2))

## [20.5.0] — 2026-11-10

- feat(account): account model use foldrun names zai, qwen, minimax and mimo; docs synced ([44d2c5b](https://github.com/foldrun-io/foldrun-cli/commit/44d2c5b))

## [20.4.0] — 2026-11-10

### New in the public API

- `foldrun keys set`
- the `--sonnet` flag
- the `--opus` flag
- the `--haiku` flag

- feat(keys): `foldrun keys set <id> --sonnet openai/gpt-6` — a gateway key's model map ([f59a9d2](https://github.com/foldrun-io/foldrun-cli/commit/f59a9d2))
- fix(keys): a login gateway key's mint says it is not metered, not "shows what it has spent" ([aad32fa](https://github.com/foldrun-io/foldrun-cli/commit/aad32fa))

### deps

- @foldrun/core ^18.0.1 ([b099eaf](https://github.com/foldrun-io/foldrun-cli/commit/b099eaf))

### docs

- sync (OpenAI and Gemini through the gateway) ([b09fe43](https://github.com/foldrun-io/foldrun-cli/commit/b09fe43))
- sync (other providers through the gateway) ([64ab6bd](https://github.com/foldrun-io/foldrun-cli/commit/64ab6bd))
- sync (gateway settings, the key's 429) ([c19c0af](https://github.com/foldrun-io/foldrun-cli/commit/c19c0af))

## [20.3.0] — 2026-11-10

### New in the public API

- `foldrun accounts prune`
- the `--unreachable` flag

- feat(accounts): list only sign-ins that work; `accounts prune` forgets the rest ([d451ce5](https://github.com/foldrun-io/foldrun-cli/commit/d451ce5))

## [20.2.0] — 2026-11-09

### New in the public API

- the `--login` flag

- feat(keys): `keys create --gateway --login`: on the operator's Claude login ([6676101](https://github.com/foldrun-io/foldrun-cli/commit/6676101))

## [20.1.0] — 2026-11-09

### New in the public API

- the `--gateway` flag
- the `--cap` flag
- the `--daily` flag

- feat(keys): `foldrun keys create --gateway --cap <usd> [--daily <usd>]` ([86e25fc](https://github.com/foldrun-io/foldrun-cli/commit/86e25fc))

## [20.0.0] — 2026-11-09

### Breaking changes

- the CLI now runs on @foldrun/core 18.0.0, a new major. (d1b0aaf)

### deps

- @foldrun/core ^18.0.0 ([d1b0aaf](https://github.com/foldrun-io/foldrun-cli/commit/d1b0aaf))

## [19.3.2] — 2026-11-09

### deps

- @foldrun/core ^17.4.0 ([cb79053](https://github.com/foldrun-io/foldrun-cli/commit/cb79053))

## [19.3.1] — 2026-11-08

### deps

- @foldrun/core ^17.3.0 ([d3a58c0](https://github.com/foldrun-io/foldrun-cli/commit/d3a58c0))

## [19.3.0] — 2026-11-08

- feat(agent network): say a doorable vendor may be held through the platform's vendor door (FOL-145) ([e4dcfc3](https://github.com/foldrun-io/foldrun-cli/commit/e4dcfc3))

## [19.2.7] — 2026-11-08

### docs

- sync network.md (a held WebKit trusts the egress CA, FOL-144) ([84470a2](https://github.com/foldrun-io/foldrun-cli/commit/84470a2))

## [19.2.6] — 2026-11-08

### deps

- @foldrun/core ^17.2.0 ([2ae79aa](https://github.com/foldrun-io/foldrun-cli/commit/2ae79aa))

## [19.2.5] — 2026-11-08

### docs

- sync network.md (a held Firefox trusts the egress CA, FOL-144) ([a243b1c](https://github.com/foldrun-io/foldrun-cli/commit/a243b1c))

## [19.2.4] — 2026-11-08

### deps

- @foldrun/core ^17.1.1 ([9483eb5](https://github.com/foldrun-io/foldrun-cli/commit/9483eb5))

## [19.2.3] — 2026-11-08

- fix(docs): every Settings → … names a tab or section that exists ([a970ffe](https://github.com/foldrun-io/foldrun-cli/commit/a970ffe))

## [19.2.2] — 2026-11-08

### docs

- bundled docs synced — the check-rule and anchor link fixes (foldrun-docs efedad3) ([9a3cde6](https://github.com/foldrun-io/foldrun-cli/commit/9a3cde6))

## [19.2.1] — 2026-11-07

### deps

- @foldrun/core ^17.1.0 ([3ceb0cc](https://github.com/foldrun-io/foldrun-cli/commit/3ceb0cc))

## [19.2.0] — 2026-11-07

### New in the public API

- `foldrun signup status`

- feat(cli): foldrun signup status — the open /v1/signup, no key sent ([a3dc64a](https://github.com/foldrun-io/foldrun-cli/commit/a3dc64a))
- fix(cli): the default platform is https://dash.foldrun.io ([f12fc9a](https://github.com/foldrun-io/foldrun-cli/commit/f12fc9a))

## [19.1.0] — 2026-11-07

- feat(cli): foldrun onboarding --to <workspace> shows its checklist; points at /dashboard/welcome ([ce1d048](https://github.com/foldrun-io/foldrun-cli/commit/ce1d048))

## [19.0.2] — 2026-11-05

### deps

- @foldrun/core ^17.0.1 ([1aa2795](https://github.com/foldrun-io/foldrun-cli/commit/1aa2795))

## [19.0.1] — 2026-11-05

- fix(cli): a key typed or pasted into a terminal — account model set --key - asked nothing and threw EAGAIN; the hidden prompt never saw a pasted Enter ([88666d2](https://github.com/foldrun-io/foldrun-cli/commit/88666d2))

## [19.0.0] — 2026-11-05

### Breaking changes

- the CLI now runs on @foldrun/core 17.0.0, a new major. (62fcd9e)

### deps

- @foldrun/core ^17.0.0 ([62fcd9e](https://github.com/foldrun-io/foldrun-cli/commit/62fcd9e))

## [18.1.0] — 2026-11-05

- docs(guide): a held step searches through the search door; name search at none (FOL-128) ([71d5b3a](https://github.com/foldrun-io/foldrun-cli/commit/71d5b3a))
- feat(agent network): say how a walled step searches (FOL-128) ([3b6d583](https://github.com/foldrun-io/foldrun-cli/commit/3b6d583))

### docs

- sync security.md (the browse service holds the browser only) ([6c65ef9](https://github.com/foldrun-io/foldrun-cli/commit/6c65ef9))
- sync network.md and security.md (the browse service, FOL-128 phase 2) ([b83dce1](https://github.com/foldrun-io/foldrun-cli/commit/b83dce1))
- sync agents.md (snapshots survive code-only releases, FOL-50) ([451f995](https://github.com/foldrun-io/foldrun-cli/commit/451f995))

## [18.0.1] — 2026-11-05

### docs

- sync (flow-step POST and DELETE removed) ([b980163](https://github.com/foldrun-io/foldrun-cli/commit/b980163))

## [18.0.0] — 2026-11-05

### Breaking changes

- the CLI now runs on @foldrun/core 16.0.0, a new major. (597d9d5)

### deps

- @foldrun/core ^16.0.0 ([597d9d5](https://github.com/foldrun-io/foldrun-cli/commit/597d9d5))

## [17.1.2] — 2026-11-05

### docs

- sync network.md from foldrun-docs (FOL-128) ([9da4c19](https://github.com/foldrun-io/foldrun-cli/commit/9da4c19))
- sync — a run's wide event and the ops trace (FOL-122) ([993d302](https://github.com/foldrun-io/foldrun-cli/commit/993d302))
- sync checks and security from foldrun-docs (FOL-130) ([aff9f61](https://github.com/foldrun-io/foldrun-cli/commit/aff9f61))

## [17.1.1] — 2026-11-05

### docs

- sync (FOL-129 sealed snapshots) ([1f0d395](https://github.com/foldrun-io/foldrun-cli/commit/1f0d395))

## [17.1.0] — 2026-11-05

### New in the public API

- the `--accept-risk` flag
- the `--clear-accept-risk` flag

- feat(runs): why a run failed in `report` and `runs`; `runs rm --until` (FOL-124) ([7df1e39](https://github.com/foldrun-io/foldrun-cli/commit/7df1e39))
- fix(a2a): --accept-risk repeats; a2a ls's accept line names every agent of the flow (FOL-112, Codex review) ([28c3042](https://github.com/foldrun-io/foldrun-cli/commit/28c3042))
- feat(cli): runs rm <id> <id>… deletes through runs/bulk, as the dashboard does (FOL-75) ([271f99a](https://github.com/foldrun-io/foldrun-cli/commit/271f99a))
- feat(a2a): a2a publish --accept-risk, a2a ls lists secret-and-code agents (FOL-112) ([122268f](https://github.com/foldrun-io/foldrun-cli/commit/122268f))

### ci

- also run against core's main — on core's dispatch, nightly, or by hand (FOL-92) ([4aadf60](https://github.com/foldrun-io/foldrun-cli/commit/4aadf60))

### deps

- @foldrun/core ^15.1.0 ([a2de7d2](https://github.com/foldrun-io/foldrun-cli/commit/a2de7d2))

### docs

- sync (FOL-73/75/112/124/123/50 merges, retention default) ([c288518](https://github.com/foldrun-io/foldrun-cli/commit/c288518))
- sync agents.md (system: snapshots, FOL-50) ([7b99c5e](https://github.com/foldrun-io/foldrun-cli/commit/7b99c5e))
- synced from foldrun-docs (FOL-73) ([c7d5efd](https://github.com/foldrun-io/foldrun-cli/commit/c7d5efd))

## [17.0.1] — 2026-11-05

### docs

- sync security.md — what our telemetry carries (FOL-121) ([683c7c0](https://github.com/foldrun-io/foldrun-cli/commit/683c7c0))

## [17.0.0] — 2026-11-05

### Breaking changes

- the CLI now runs on @foldrun/core 15.0.0, a new major. (3ef0dce)

### deps

- @foldrun/core ^15.0.0 ([3ef0dce](https://github.com/foldrun-io/foldrun-cli/commit/3ef0dce))

## [16.1.0] — 2026-11-05

- feat(agent network): say where a browsing agent's list holds (FOL-110 phase 3) ([f3ca793](https://github.com/foldrun-io/foldrun-cli/commit/f3ca793))
- feat(cli): usage compute shows runs waiting against the limit; waiting_cap hint (FOL-100) ([4f46321](https://github.com/foldrun-io/foldrun-cli/commit/4f46321))

## [16.0.3] — 2026-11-05

### deps

- @foldrun/core ^14.5.0 ([d9ae92d](https://github.com/foldrun-io/foldrun-cli/commit/d9ae92d))

## [16.0.2] — 2026-11-05

- fix(observe): start-up table shows when each phase began and which ran in parallel (FOL-74) ([b1e6329](https://github.com/foldrun-io/foldrun-cli/commit/b1e6329))

## [16.0.1] — 2026-11-04

### deps

- @foldrun/core ^14.4.0 ([807fa0c](https://github.com/foldrun-io/foldrun-cli/commit/807fa0c))

## [16.0.0] — 2026-11-04

### Breaking changes

- a bare `foldrun observe` covers the last 7 days, as the (9709069)

### New in the public API

- `foldrun eval trends`
- `foldrun runs outputs`
- `foldrun usage budget`
- `foldrun billing invoices`

- fix(cli): runs reaches a deep --page, and --json on an empty account is still JSON ([dceaec8](https://github.com/foldrun-io/foldrun-cli/commit/dceaec8))
- fix(cli): every billing verb says when there is no billing; runs --all and budget edge cases ([8e11f9e](https://github.com/foldrun-io/foldrun-cli/commit/8e11f9e))
- feat(observe)!: the account Observe analysis in `foldrun observe`; `foldrun eval trends` ([9709069](https://github.com/foldrun-io/foldrun-cli/commit/9709069))
- feat(runs): foldrun runs pages (--before, --page, --all, --json) and foldrun runs outputs lists what a run archived ([e57970d](https://github.com/foldrun-io/foldrun-cli/commit/e57970d))
- feat(cli): usage budget and billing invoices ([187a1bb](https://github.com/foldrun-io/foldrun-cli/commit/187a1bb))

## [15.0.0] — 2026-11-04

### Breaking changes

- `foldrun keys create <label>` with no --expires made a key (a260a09)

- feat(cli)!: keys create defaults to 90 days, as the dashboard does ([a260a09](https://github.com/foldrun-io/foldrun-cli/commit/a260a09))
- fix(cli): source share asks the platform to move it, in one call ([b2053ba](https://github.com/foldrun-io/foldrun-cli/commit/b2053ba))

## [14.4.1] — 2026-11-04

### deps

- @foldrun/core ^14.3.5 ([d48ba5c](https://github.com/foldrun-io/foldrun-cli/commit/d48ba5c))

## [14.4.0] — 2026-11-04

### New in the public API

- `foldrun flow inputs`
- `foldrun flow inputs save`
- `foldrun runs views save`
- `foldrun runs views rm`
- `foldrun mcp clients add`
- `foldrun storage ls`
- `foldrun billing wallet clear email`
- `foldrun billing details set`
- `foldrun account clear compute`
- `foldrun workspace clear compute`
- `foldrun secrets ls`
- `foldrun secrets rm`
- `foldrun source put`
- `foldrun source share`
- the `--no-task` flag
- the `--isolated` flag
- the `--page` flag
- the `--write` flag
- the `--token-auth` flag
- the `--jwks-file` flag
- the `--event-wait` flag
- the `--clear-address` flag
- the `--clear-email` flag
- the `--clear-abn` flag
- the `--use` flag
- the `--backup` flag
- the `--oauth2` flag
- the `--with-client` flag
- the `--if-workspaces` flag
- the `--empty` flag
- the `--clear-name` flag
- the `--clear-description` flag
- the `--clear-examples` flag
- the `--return-immediately` flag
- the `--subject-secret` flag
- the `--requested-token-type` flag
- the `--generate-key` flag
- the `--revoke-url` flag
- the `--dpop` flag
- the `--device` flag
- …and 2 more

- fix(cli): a source share that stops mid-delete names every file still to remove ([016d735](https://github.com/foldrun-io/foldrun-cli/commit/016d735))
- fix(cli): source share deletes only the files it copied, never their folder ([20f536e](https://github.com/foldrun-io/foldrun-cli/commit/20f536e))
- feat(cli): dashboard parity C — what the dashboard did that the CLI could not ([bb496b8](https://github.com/foldrun-io/foldrun-cli/commit/bb496b8))
- feat(cli): clear what the dashboard clears one at a time; usage prints by flow and by agent ([5ae3267](https://github.com/foldrun-io/foldrun-cli/commit/5ae3267))
- feat(cli): dashboard parity — secret health, trigger log, storage ls --all, model set --use ([3c6a38d](https://github.com/foldrun-io/foldrun-cli/commit/3c6a38d))
- feat(cli): saved run views, run selections, reject a wait: event step, mark all read, assistant --page ([1bbcef5](https://github.com/foldrun-io/foldrun-cli/commit/1bbcef5))

## [14.3.1] — 2026-11-04

### docs

- the mail sender is set signed in, never by a key (synced) ([59cfc11](https://github.com/foldrun-io/foldrun-cli/commit/59cfc11))

## [14.3.0] — 2026-11-04

### New in the public API

- `foldrun me`
- `foldrun me name`
- `foldrun team invite`
- `foldrun team role`
- `foldrun team access`
- `foldrun team remove`
- the `--no-send` flag

- feat(team): foldrun team invite|role|access|remove and foldrun me (name, timezone) ([cb76400](https://github.com/foldrun-io/foldrun-cli/commit/cb76400))

## [14.2.3] — 2026-11-04

### fix

- four CLI parity bugs from the dashboard audit ([0369512](https://github.com/foldrun-io/foldrun-cli/commit/0369512))

## [14.2.2] — 2026-11-04

### deps

- @foldrun/core ^14.3.4 ([b77bb81](https://github.com/foldrun-io/foldrun-cli/commit/b77bb81))

## [14.2.1] — 2026-11-04

- ci(release): retry GitHub 5xx; a failed merge hint no longer turns ci red ([ba49c80](https://github.com/foldrun-io/foldrun-cli/commit/ba49c80))

### chore

- read job blocks through core alone, no CLI copy of the fold (FOL-93) ([892c908](https://github.com/foldrun-io/foldrun-cli/commit/892c908))

### deps

- @foldrun/core ^14.3.3 ([1e45b6f](https://github.com/foldrun-io/foldrun-cli/commit/1e45b6f))

## [14.2.0] — 2026-11-04

- feat(billing): billing wallet shows the foldrun.ir link to pay in Toman ([9aeb515](https://github.com/foldrun-io/foldrun-cli/commit/9aeb515))

## [14.1.3] — 2026-11-04

### deps

- @foldrun/core ^14.3.2 ([0c04bcd](https://github.com/foldrun-io/foldrun-cli/commit/0c04bcd))

## [14.1.2] — 2026-11-04

- chore(deps-dev): bump @types/node (#59) ([66995c1](https://github.com/foldrun-io/foldrun-cli/commit/66995c1))

## [14.1.1] — 2026-11-03

- ci(release): publish with npm provenance ([bcf5cbb](https://github.com/foldrun-io/foldrun-cli/commit/bcf5cbb))

### deps

- @foldrun/core ^14.3.1 ([09ffeea](https://github.com/foldrun-io/foldrun-cli/commit/09ffeea))

## [14.1.0] — 2026-11-03

- feat(flow): flow set takes max_output_tokens; docs synced ([a6f1ca4](https://github.com/foldrun-io/foldrun-cli/commit/a6f1ca4))

## [14.0.7] — 2026-11-03

### deps

- @foldrun/core ^14.3.0 ([832b415](https://github.com/foldrun-io/foldrun-cli/commit/832b415))

## [14.0.6] — 2026-11-03

### deps

- @foldrun/core ^14.2.1 ([4762335](https://github.com/foldrun-io/foldrun-cli/commit/4762335))

## [14.0.5] — 2026-11-03

### deps

- @foldrun/core ^14.2.0 ([d9cb755](https://github.com/foldrun-io/foldrun-cli/commit/d9cb755))

## [14.0.4] — 2026-11-03

### docs

- sync — config/effort-fitted ([f0a4ea2](https://github.com/foldrun-io/foldrun-cli/commit/f0a4ea2))

## [14.0.3] — 2026-11-03

### deps

- @foldrun/core ^14.1.0 ([40ad100](https://github.com/foldrun-io/foldrun-cli/commit/40ad100))

## [14.0.2] — 2026-11-03

### docs

- sync — GPT-6 effort levels ([12b2cb8](https://github.com/foldrun-io/foldrun-cli/commit/12b2cb8))

## [14.0.1] — 2026-11-03

### deps

- @foldrun/core ^14.0.1 ([ad39c5c](https://github.com/foldrun-io/foldrun-cli/commit/ad39c5c))

### docs

- sync — OpenAI over Responses; effort per provider ([da71fb6](https://github.com/foldrun-io/foldrun-cli/commit/da71fb6))

## [14.0.0] — 2026-11-03

### Breaking changes

- the CLI now runs on @foldrun/core 14.0.0, a new major. (254e925)

### deps

- @foldrun/core ^14.0.0 ([254e925](https://github.com/foldrun-io/foldrun-cli/commit/254e925))

## [13.2.0] — 2026-11-03

- feat(account): use foldrun --provider deepseek|moonshot (OpenRouter dropped); docs synced ([ccafa59](https://github.com/foldrun-io/foldrun-cli/commit/ccafa59))

## [13.1.1] — 2026-11-03

### deps

- @foldrun/core ^13.1.1 ([eaf8c7b](https://github.com/foldrun-io/foldrun-cli/commit/eaf8c7b))

## [13.1.0] — 2026-11-03

- feat(account): `account model use foldrun --provider <p>`, `use own`, `prices` ([c570fa4](https://github.com/foldrun-io/foldrun-cli/commit/c570fa4))

### docs

- sync — foldrun's models in providers, billing, FAQ, getting started ([ee108ee](https://github.com/foldrun-io/foldrun-cli/commit/ee108ee))

## [13.0.1] — 2026-11-03

### deps

- @foldrun/core ^13.1.0 ([6bce694](https://github.com/foldrun-io/foldrun-cli/commit/6bce694))

## [13.0.0] — 2026-11-02

### Breaking changes

- the CLI now runs on @foldrun/core 13.0.0, a new major. (c1383bd)

### deps

- @foldrun/core ^13.0.0 ([c1383bd](https://github.com/foldrun-io/foldrun-cli/commit/c1383bd))

## [12.0.6] — 2026-11-02

### deps

- @foldrun/core ^12.2.0 ([d95e538](https://github.com/foldrun-io/foldrun-cli/commit/d95e538))

## [12.0.5] — 2026-11-02

### deps

- @foldrun/core ^12.1.0 ([82cce4a](https://github.com/foldrun-io/foldrun-cli/commit/82cce4a))

## [12.0.4] — 2026-11-02

- chore(hooks): pre-push names where the suites run now (each repo's CI, the dev pipeline) ([34eade6](https://github.com/foldrun-io/foldrun-cli/commit/34eade6))

### deps

- @foldrun/core ^12.0.3 ([99dea9f](https://github.com/foldrun-io/foldrun-cli/commit/99dea9f))
- @foldrun/core ^12.0.2 ([f0df81c](https://github.com/foldrun-io/foldrun-cli/commit/f0df81c))

## [12.0.3] — 2026-11-02

### ci

- one security gate in every repo (.githooks/security.sh) ([5e0a8b1](https://github.com/foldrun-io/foldrun-cli/commit/5e0a8b1))

## [12.0.2] — 2026-11-02

### deps

- @foldrun/core ^12.0.1 ([afec2cf](https://github.com/foldrun-io/foldrun-cli/commit/afec2cf))

## [12.0.1] — 2026-11-02

- chore(hooks): foldrun.checksHost github — the suites run on GitHub CI ([49f1bb3](https://github.com/foldrun-io/foldrun-cli/commit/49f1bb3))

## [12.0.0] — 2026-11-02

### Breaking changes

- the CLI now runs on @foldrun/core 12.0.0, a new major. (2191efc)

### deps

- @foldrun/core ^12.0.0 ([2191efc](https://github.com/foldrun-io/foldrun-cli/commit/2191efc))

## [11.1.0] — 2026-11-02

- fix(agent network): read network.browses loosely so the CLI typechecks against the published core ([b215e07](https://github.com/foldrun-io/foldrun-cli/commit/b215e07))
- feat(agent network): say when a browsing agent is not held to its list (FOL-110 phase 1) ([85bc4bb](https://github.com/foldrun-io/foldrun-cli/commit/85bc4bb))

## [11.0.5] — 2026-11-01

### deps

- @foldrun/core ^11.2.2 ([145a16d](https://github.com/foldrun-io/foldrun-cli/commit/145a16d))

## [11.0.4] — 2026-11-01

- ci(hooks): box checks use a short TMPDIR and install nested packages ([6d6a44d](https://github.com/foldrun-io/foldrun-cli/commit/6d6a44d))
- ci(hooks): pre-push can run the repo checks on another machine (foldrun.checksHost) ([697c806](https://github.com/foldrun-io/foldrun-cli/commit/697c806))

### docs

- sync the bundled docs (mcp.md: a machine client's revoke ends that token only) ([ad66372](https://github.com/foldrun-io/foldrun-cli/commit/ad66372))

## [11.0.3] — 2026-11-01

### deps

- @foldrun/core ^11.2.1 ([591b3bd](https://github.com/foldrun-io/foldrun-cli/commit/591b3bd))

## [11.0.2] — 2026-11-01

### deps

- @foldrun/core ^11.2.0 ([b0e9e8b](https://github.com/foldrun-io/foldrun-cli/commit/b0e9e8b))

## [11.0.1] — 2026-11-01

### deps

- @foldrun/core ^11.1.0 ([f1f939e](https://github.com/foldrun-io/foldrun-cli/commit/f1f939e))

## [11.0.0] — 2026-11-01

### Breaking changes

- @foldrun/core ^11.0.0 (d8cea08)

- feat(secrets): --kind token-exchange (part I) ([01ab5d7](https://github.com/foldrun-io/foldrun-cli/commit/01ab5d7))
- feat(connect): --dpop, and --token-auth mtls with --cert-file and --key-file (part H) ([61db081](https://github.com/foldrun-io/foldrun-cli/commit/61db081))
- feat(mcp): foldrun mcp clients add — register a machine client (part G) ([c2c5a20](https://github.com/foldrun-io/foldrun-cli/commit/c2c5a20))
- feat(connect): --device — connect with a code, through the platform or locally (part F) ([979c245](https://github.com/foldrun-io/foldrun-cli/commit/979c245))
- feat(connect): --token-auth jwt with --key-file, --cert-file or --generate-key (part E) ([6c0c8c5](https://github.com/foldrun-io/foldrun-cli/commit/6c0c8c5))

### deps

- @foldrun/core ^11.0.0 ([d8cea08](https://github.com/foldrun-io/foldrun-cli/commit/d8cea08))

## [10.6.0] — 2026-11-01

- feat(connect): --issuer discovery, --revoke-url, PAR; secrets rm revokes (parts B, C) ([c36f6fd](https://github.com/foldrun-io/foldrun-cli/commit/c36f6fd))

### deps

- @foldrun/core ^9.5.0 ([eac447a](https://github.com/foldrun-io/foldrun-cli/commit/eac447a))
- @foldrun/core ^9.4.0 ([0202136](https://github.com/foldrun-io/foldrun-cli/commit/0202136))

## [10.5.0] — 2026-11-01

- feat(connect): --token-auth basic|post|none; core's token request builder ([4b41e9e](https://github.com/foldrun-io/foldrun-cli/commit/4b41e9e))

## [10.4.0] — 2026-11-01

### New in the public API

- `foldrun mcp connections`
- `foldrun mcp disconnect`

- feat(mcp): foldrun mcp connections / disconnect — the AI apps connected over OAuth ([8dac2f8](https://github.com/foldrun-io/foldrun-cli/commit/8dac2f8))

## [10.3.1] — 2026-11-01

### deps

- @foldrun/core ^9.2.1 ([3d3a9e7](https://github.com/foldrun-io/foldrun-cli/commit/3d3a9e7))

## [10.3.0] — 2026-11-01

### New in the public API

- `foldrun mcp`
- the `--read-only` flag

- feat(mcp): foldrun mcp — this account as MCP tools for an AI app, over stdio ([0d5977b](https://github.com/foldrun-io/foldrun-cli/commit/0d5977b))

## [10.2.0] — 2026-11-01

### New in the public API

- `foldrun keys create`
- `foldrun a2a ls`
- `foldrun a2a publish`
- `foldrun a2a unpublish`
- `foldrun a2a card`
- `foldrun a2a call`
- `foldrun a2a status`
- the `--a2a` flag
- the `--flows` flag
- the `--max-tasks` flag
- the `--example` flag
- the `--public-card` flag
- the `--private-card` flag
- the `--key-env` flag
- the `--context` flag
- the `--max-wait` flag
- the `--card` flag

- feat(a2a): foldrun a2a ls|publish|unpublish|card|call|status|cancel and A2A keys ([7ec0a35](https://github.com/foldrun-io/foldrun-cli/commit/7ec0a35))

### deps

- @foldrun/core ^9.2.0 ([fc81562](https://github.com/foldrun-io/foldrun-cli/commit/fc81562))

## [10.1.1] — 2026-10-30

### deps

- @foldrun/core ^9.1.0 ([22be59e](https://github.com/foldrun-io/foldrun-cli/commit/22be59e))

## [10.1.0] — 2026-10-30

### New in the public API

- `foldrun secrets workspaces`
- the `--none` flag
- the `--workspaces` flag

- feat(secrets): secrets workspaces / set --workspaces; masked share ids; check --online note ([2bc54f1](https://github.com/foldrun-io/foldrun-cli/commit/2bc54f1))

## [10.0.0] — 2026-10-30

### Breaking changes

- the CLI now runs on @foldrun/core 9.0.0, a new major. (790a0cb)

- fix(storage): send the file size when asking for an upload URL ([11f13c7](https://github.com/foldrun-io/foldrun-cli/commit/11f13c7))

### deps

- @foldrun/core ^9.0.0 ([790a0cb](https://github.com/foldrun-io/foldrun-cli/commit/790a0cb))

## [9.0.3] — 2026-10-30

### deps

- @foldrun/core ^8.0.1 ([d36fa9d](https://github.com/foldrun-io/foldrun-cli/commit/d36fa9d))

## [9.0.2] — 2026-10-30

### chore

- remove dead code, and refuse unused locals at typecheck ([174de9e](https://github.com/foldrun-io/foldrun-cli/commit/174de9e))

## [9.0.1] — 2026-10-30

- fix(flags): the platform's operator changes flags, not a super admin ([9fe926f](https://github.com/foldrun-io/foldrun-cli/commit/9fe926f))

## [9.0.0] — 2026-10-29

### Breaking changes

- the CLI now runs on @foldrun/core 8.0.0, a new major. (ea452b5)

### deps

- @foldrun/core ^8.0.0 ([ea452b5](https://github.com/foldrun-io/foldrun-cli/commit/ea452b5))

## [8.1.2] — 2026-10-29

### deps

- @foldrun/core ^7.0.2 ([4ce4b3d](https://github.com/foldrun-io/foldrun-cli/commit/4ce4b3d))

## [8.1.1] — 2026-10-29

### deps

- @foldrun/core ^7.0.1 ([7855d3a](https://github.com/foldrun-io/foldrun-cli/commit/7855d3a))

### docs

- sync from foldrun-docs (CLI renewal retry and unwritable credentials) ([d71e311](https://github.com/foldrun-io/foldrun-cli/commit/d71e311))

### fix

- renewal never loses the new key, and runs on every remote command (FOL-71 review) ([1f3b21f](https://github.com/foldrun-io/foldrun-cli/commit/1f3b21f))

## [8.1.0] — 2026-10-29

### feat

- renew CLI-login keys; clearer login and network_enforce output; pull into an empty folder stays there (FOL-71, FOL-105, FOL-104) ([1155ae6](https://github.com/foldrun-io/foldrun-cli/commit/1155ae6))

### fix

- --wait shows why a run failed (FOL-106) ([d77fc92](https://github.com/foldrun-io/foldrun-cli/commit/d77fc92))

## [8.0.0] — 2026-10-29

### Breaking changes

- the CLI now runs on @foldrun/core 7.0.0, a new major. (dbf2b2e)

### deps

- @foldrun/core ^7.0.0 ([dbf2b2e](https://github.com/foldrun-io/foldrun-cli/commit/dbf2b2e))

## [7.1.0] — 2026-10-29

### New in the public API

- `foldrun team invites`
- `foldrun team invites revoke`

- feat(team): foldrun team invites [--all] and team invites revoke <id> ([83a03b4](https://github.com/foldrun-io/foldrun-cli/commit/83a03b4))

## [7.0.0] — 2026-10-29

### Breaking changes

- the CLI now runs on @foldrun/core 6.0.0, a new major. (2ae2d0a)

### deps

- @foldrun/core ^6.0.0 ([2ae2d0a](https://github.com/foldrun-io/foldrun-cli/commit/2ae2d0a))

## [6.0.0] — 2026-10-28

### Breaking changes

- the CLI now runs on @foldrun/core 5.0.0, a new major. (ac33b83)

### deps

- @foldrun/core ^5.0.0 ([ac33b83](https://github.com/foldrun-io/foldrun-cli/commit/ac33b83))

## [5.0.2] — 2026-10-28

- fix(security): pull and downloads never write outside their folder; browser opens web pages only ([7d4af08](https://github.com/foldrun-io/foldrun-cli/commit/7d4af08))

## [5.0.1] — 2026-10-28

### docs

- sync api.md, budgets-and-billing.md, cli.md, feature-flags.md, status.md ([99fd980](https://github.com/foldrun-io/foldrun-cli/commit/99fd980))

## [5.0.0] — 2026-10-28

### Breaking changes

- the CLI now runs on @foldrun/core 4.0.0, a new major. (53a02dd)

### deps

- @foldrun/core ^4.0.0 ([53a02dd](https://github.com/foldrun-io/foldrun-cli/commit/53a02dd))

## [4.0.1] — 2026-10-28

### docs

- sync agents.md, team-and-access.md ([8bee35e](https://github.com/foldrun-io/foldrun-cli/commit/8bee35e))

## [4.0.0] — 2026-10-28

### Breaking changes

- the CLI now runs on @foldrun/core 3.0.0, a new major. (7a3494f)

### deps

- @foldrun/core ^3.0.0 ([7a3494f](https://github.com/foldrun-io/foldrun-cli/commit/7a3494f))

## [3.0.1] — 2026-10-28

### deps

- @foldrun/core ^2.14.3 ([52ada05](https://github.com/foldrun-io/foldrun-cli/commit/52ada05))

### docs

- sync security.md and api.md (FOL-96) ([444f07d](https://github.com/foldrun-io/foldrun-cli/commit/444f07d))
- sync self-hosting note (FOL-96) ([e913958](https://github.com/foldrun-io/foldrun-cli/commit/e913958))

## [3.0.0] — 2026-10-28

### Breaking changes

- `foldrun billing credit` is gone (it was never deprecated)

- fix(cli): retire billing credit, point at billing top-up (FOL-94) ([7922099](https://github.com/foldrun-io/foldrun-cli/commit/7922099))

## [2.10.12] — 2026-10-27

### docs

- sync api.md, budgets-and-billing.md ([1333baa](https://github.com/foldrun-io/foldrun-cli/commit/1333baa))
- sync api.md ([94cb521](https://github.com/foldrun-io/foldrun-cli/commit/94cb521))

## [2.10.11] — 2026-10-27

### docs

- sync budgets-and-billing.md ([66bb1bc](https://github.com/foldrun-io/foldrun-cli/commit/66bb1bc))

## [2.10.10] — 2026-10-27

### docs

- sync budgets-and-billing.md ([a1527b7](https://github.com/foldrun-io/foldrun-cli/commit/a1527b7))

## [2.10.9] — 2026-10-27

### docs

- sync budgets-and-billing.md ([74d2ed4](https://github.com/foldrun-io/foldrun-cli/commit/74d2ed4))

## [2.10.8] — 2026-10-27

### docs

- sync security.md (dashboard CSP) ([12cf7de](https://github.com/foldrun-io/foldrun-cli/commit/12cf7de))

## [2.10.7] — 2026-10-27

### docs

- synced (extra credits, pay as you go) ([9bd9d99](https://github.com/foldrun-io/foldrun-cli/commit/9bd9d99))

## [2.10.6] — 2026-10-27

### docs

- synced (cold-start wait) ([ebeebc6](https://github.com/foldrun-io/foldrun-cli/commit/ebeebc6))

## [2.10.5] — 2026-10-27

### deps

- @foldrun/core ^2.14.2 ([abd3f79](https://github.com/foldrun-io/foldrun-cli/commit/abd3f79))

## [2.10.4] — 2026-10-27

- ci(release): the same change rule and release recovery as core ([7a31780](https://github.com/foldrun-io/foldrun-cli/commit/7a31780))

## [2.10.3] — 2026-10-27

- ci(release): bump-core starts over from a fresh main when its push loses, forward only ([c44e8e6](https://github.com/foldrun-io/foldrun-cli/commit/c44e8e6))

### deps

- @foldrun/core ^2.14.1 ([d2d32f3](https://github.com/foldrun-io/foldrun-cli/commit/d2d32f3))

## [2.10.2] — 2026-10-27

- ci(release): bump-core waits for the core it was told of — npm's latest lags the dispatch ([4f02749](https://github.com/foldrun-io/foldrun-cli/commit/4f02749))

## [2.10.1] — 2026-10-27

- ci(release): release-merge looks for its own evidence; connect tests take free ports ([1ca98cb](https://github.com/foldrun-io/foldrun-cli/commit/1ca98cb))
- ci(release): automatic CLI releases — move onto each new core, merge the release PR once ci passes ([184ab6f](https://github.com/foldrun-io/foldrun-cli/commit/184ab6f))

## [2.10.0] — 2026-10-27

### New in the public API

- `foldrun flow compute`

- feat(compute): flow compute, workspace and account compute with disk, every level in usage compute ([f1f757f](https://github.com/foldrun-io/foldrun-cli/commit/f1f757f))
- feat(usage): foldrun usage compute lists the steps waiting for room ([7b359fe](https://github.com/foldrun-io/foldrun-cli/commit/7b359fe))

### deps

- @foldrun/core ^2.14.0 — compute at four levels, disk, flow compute: in check ([3951ae1](https://github.com/foldrun-io/foldrun-cli/commit/3951ae1))

### docs

- synced (cloudflare trust mode) ([723a388](https://github.com/foldrun-io/foldrun-cli/commit/723a388))

## [2.9.1] — 2026-10-26

### docs

- synced (installer needs a local Docker) ([587b53a](https://github.com/foldrun-io/foldrun-cli/commit/587b53a))
- synced (setup link and tunnel) ([7796f79](https://github.com/foldrun-io/foldrun-cli/commit/7796f79))
- synced (setup link on 127.0.0.1) ([1ce2c0e](https://github.com/foldrun-io/foldrun-cli/commit/1ce2c0e))
- synced (self-hosting setup link and checks) ([d1d1227](https://github.com/foldrun-io/foldrun-cli/commit/d1d1227))
- synced (the installer sets Docker up) ([52ceb56](https://github.com/foldrun-io/foldrun-cli/commit/52ceb56))
- synced (a step's disk is scratch space) ([cfff659](https://github.com/foldrun-io/foldrun-cli/commit/cfff659))

## [2.9.0] — 2026-10-26

### New in the public API

- `foldrun usage compute`

### deps

- @foldrun/core ^2.13.0 (resources:, compute:, the compute pool) ([ac8bd2a](https://github.com/foldrun-io/foldrun-cli/commit/ac8bd2a))

### docs

- synced (the compute pool needs k8s isolation) ([c5946a3](https://github.com/foldrun-io/foldrun-cli/commit/c5946a3))
- size: and resources: in the agent guide; synced docs ([cac0b2d](https://github.com/foldrun-io/foldrun-cli/commit/cac0b2d))
- synced (size classes cap cores) ([e0bba39](https://github.com/foldrun-io/foldrun-cli/commit/e0bba39))
- synced (self-hosting: one command, ready-made images) ([e5337f0](https://github.com/foldrun-io/foldrun-cli/commit/e5337f0))

### feat

- foldrun usage compute, and foldrun account set compute vcpu <n> memory <GiB> ([322df02](https://github.com/foldrun-io/foldrun-cli/commit/322df02))

## [2.8.1] — 2026-10-26

### ci

- read the public foldrun-core with the job's own token ([0cfa6b8](https://github.com/foldrun-io/foldrun-cli/commit/0cfa6b8))

### deps

- @foldrun/core ^2.12.1 ([15220fa](https://github.com/foldrun-io/foldrun-cli/commit/15220fa))
- TypeScript 7.0.2 ([af89c00](https://github.com/foldrun-io/foldrun-cli/commit/af89c00))

## [2.8.0] — 2026-10-25

### billing

- print the platform's notices instead of guessing from the numbers ([a7a7118](https://github.com/foldrun-io/foldrun-cli/commit/a7a7118))

### ci

- GitHub's hosted runners, now that this repository is public ([7513582](https://github.com/foldrun-io/foldrun-cli/commit/7513582))

### deps

- @foldrun/core ^2.12.0 (the FSL release) ([2d68eb5](https://github.com/foldrun-io/foldrun-cli/commit/2d68eb5))

### docs

- synced (API version 2026-10-26) ([b4a87c0](https://github.com/foldrun-io/foldrun-cli/commit/b4a87c0))
- the billing verbs are the hosted platform's; synced docs; a neutral test desk ([0162f6d](https://github.com/foldrun-io/foldrun-cli/commit/0162f6d))
- synced — source-available, and your own server ([4241442](https://github.com/foldrun-io/foldrun-cli/commit/4241442))

### licence

- Functional Source License 1.1 (Apache 2.0 future licence) ([1861a19](https://github.com/foldrun-io/foldrun-cli/commit/1861a19))

## [2.7.0] — 2026-10-25

### New in the public API

- `foldrun flow filter`
- `foldrun eval compare`
- `foldrun eval improve`
- `foldrun proposals`
- `foldrun eval grades`
- `foldrun eval grade`
- `foldrun inbox`
- `foldrun inbox read`
- the `--models` flag
- the `--repeat` flag
- the `--max-usd` flag
- the `--no-wait` flag
- the `--team` flag
- the `--unread` flag
- the `--dismissed` flag
- the `--started` flag
- the `--mine` flag

- fix(deps): zod 4.6.7, body-parser 2.4, fast-uri (npm audit) ([d78d5af](https://github.com/foldrun-io/foldrun-cli/commit/d78d5af))

### deps

- @foldrun/core ^2.11.0 ([64e16b7](https://github.com/foldrun-io/foldrun-cli/commit/64e16b7))

### docs

- sync (fetch: anthropic answered by foldrun's fetch) ([b534a1e](https://github.com/foldrun-io/foldrun-cli/commit/b534a1e))
- sync network.md (browser scripts need the proxy credentials) ([e2e8bdb](https://github.com/foldrun-io/foldrun-cli/commit/e2e8bdb))
- sandbox: own hands back its files too; synced docs (on-fail/retry after a spent cap) ([eaf5d73](https://github.com/foldrun-io/foldrun-cli/commit/eaf5d73))

### feat

- eval grades/grade/compare/improve, proposals, inbox, flow filter ([e4f27da](https://github.com/foldrun-io/foldrun-cli/commit/e4f27da))

### fix

- read sandbox and network from the guardrail block (FOL-77) (#35) ([3103947](https://github.com/foldrun-io/foldrun-cli/commit/3103947))

## [2.6.0] — 2026-10-22

### Deprecated

Still here and still working; to be removed in a later major. Move off them now.

- the `--provider` flag

### New in the public API

- the `--authorize-param` flag

- feat(agent link): --isolated writes sandbox: own on the worker ([4dd7b39](https://github.com/foldrun-io/foldrun-cli/commit/4dd7b39))

### deps

- @foldrun/core ^2.8.0 (sandbox: own sub-agents) ([39bc630](https://github.com/foldrun-io/foldrun-cli/commit/39bc630))

### feat

- --authorize-param name=value on connect and secrets clients add; --provider deprecated ([fec978f](https://github.com/foldrun-io/foldrun-cli/commit/fec978f))

## [2.5.0] — 2026-10-22

### New in the public API

- `foldrun identity`
- the `--basic-user` flag
- the `--basic-password` flag
- the `--subject` flag
- the `--cert-file` flag
- the `--passphrase` flag
- the `--export` flag
- the `--audience` flag
- the `--no-pkce` flag
- the `--issuer` flag

- feat(identity): foldrun identity; secrets set --kind identity --audience ([f6a8255](https://github.com/foldrun-io/foldrun-cli/commit/f6a8255))
- feat(secrets): --kind client-cert (--cert-file, --key-file, --passphrase, --export) ([2633cfe](https://github.com/foldrun-io/foldrun-cli/commit/2633cfe))
- feat(secrets): --subject for service accounts; --basic-user/--basic-password for api secrets ([37d4860](https://github.com/foldrun-io/foldrun-cli/commit/37d4860))
- feat(connect): PKCE by default, public apps, --no-pkce and --issuer ([e250b12](https://github.com/foldrun-io/foldrun-cli/commit/e250b12))
- feat(connect): --client <saved> --scopes asks for this connection's own scopes ([acbd329](https://github.com/foldrun-io/foldrun-cli/commit/acbd329))

### deps

- @foldrun/core ^2.7.0 (public apps, Basic, client certificates, identities on this machine) ([a0e36bb](https://github.com/foldrun-io/foldrun-cli/commit/a0e36bb))

## [2.4.0] — 2026-10-21

### New in the public API

- `foldrun jobs`
- the `--last` flag
- the `--run` flag

- feat(cli): eval --to starts async and polls its own run; --run <id> and --last read verdicts ([151d654](https://github.com/foldrun-io/foldrun-cli/commit/151d654))
- fix(cli): init scaffolds in the directory it is given ([c74e3fd](https://github.com/foldrun-io/foldrun-cli/commit/c74e3fd))

### deps

- @foldrun/core ^2.6.0 (the four job blocks in foldrun check) ([b69c361](https://github.com/foldrun-io/foldrun-cli/commit/b69c361))

### docs

- sync checks, evals and flows from foldrun-docs 4717659 ([8ae181f](https://github.com/foldrun-io/foldrun-cli/commit/8ae181f))

### feat

- foldrun jobs; account/workspace set <job>.<field>; owner, alerts, judge ([36b9de7](https://github.com/foldrun-io/foldrun-cli/commit/36b9de7))

## [2.3.0] — 2026-10-21

### New in the public API

- `foldrun runs views`
- `foldrun runs doctor`
- `foldrun insights`
- `foldrun issues`
- `foldrun issues show`
- `foldrun issues doctor`
- the `--stale` flag
- the `--online` flag
- the `--should` flag
- the `--outcome` flag
- the `--tool-error` flag
- the `--min-tokens` flag
- the `--min-secs` flag
- the `--view` flag
- the `--compare` flag
- the `--tree` flag
- the `--calls` flag
- the `--for` flag
- the `--times` flag
- the `--reason` flag
- the `--stop` flag

- feat(cli): account telemetry — set, clear, test ([25359f6](https://github.com/foldrun-io/foldrun-cli/commit/25359f6))
- feat(cli): agent ls shows the last run; --stale [days] ([8274df8](https://github.com/foldrun-io/foldrun-cli/commit/8274df8))
- feat(cli): account and workspace pause / resume, with --reason and --stop ([6785a92](https://github.com/foldrun-io/foldrun-cli/commit/6785a92))
- feat(cli): set network_enforce on|off for the account and a workspace ([d28bd27](https://github.com/foldrun-io/foldrun-cli/commit/d28bd27))
- feat(cli): agent ls shows each agent's owner ([a07d208](https://github.com/foldrun-io/foldrun-cli/commit/a07d208))
- ci(dependabot): say that the bot key must be a Dependabot secret too ([e9e81e7](https://github.com/foldrun-io/foldrun-cli/commit/e9e81e7))
- build(deps): bump actions/create-github-app-token (#33) ([327a4f6](https://github.com/foldrun-io/foldrun-cli/commit/327a4f6))
- feat(cli): foldrun issues doctor <id> — the run doctor on an issue's newest run ([fc1fdeb](https://github.com/foldrun-io/foldrun-cli/commit/fc1fdeb))
- fix(cli): check reports an agent whose frontmatter does not parse; parse without gray-matter's cache ([58d7547](https://github.com/foldrun-io/foldrun-cli/commit/58d7547))
- docs(cli): tools: [peers] in the managed AGENTS.md block and synced docs ([aa54b11](https://github.com/foldrun-io/foldrun-cli/commit/aa54b11))
- feat(cli): foldrun report says why a step's prompt cache missed ([45a6886](https://github.com/foldrun-io/foldrun-cli/commit/45a6886))
- fix(cli): saved views apply every filter as the dashboard does (Codex review of FOL-72) ([fc16640](https://github.com/foldrun-io/foldrun-cli/commit/fc16640))
- feat(cli): promote --should (FOL-72 step 10) ([b33c162](https://github.com/foldrun-io/foldrun-cli/commit/b33c162))
- feat(cli): runs --tool/--tool-error/--agent/--model/--min-tokens/--min-secs/--view; runs views (FOL-72 step 9) ([b149458](https://github.com/foldrun-io/foldrun-cli/commit/b149458))
- feat(cli): foldrun insights (FOL-72 step 8) ([07f0cbf](https://github.com/foldrun-io/foldrun-cli/commit/07f0cbf))
- feat(cli): issues snooze --times; regressed and missed shown (FOL-72 step 7) ([d4f3901](https://github.com/foldrun-io/foldrun-cli/commit/d4f3901))
- feat(cli): report --compare; rerun --instruction (FOL-72 step 6) ([3640c0d](https://github.com/foldrun-io/foldrun-cli/commit/3640c0d))
- feat(cli): foldrun report --tree (FOL-72 step 5) ([33da831](https://github.com/foldrun-io/foldrun-cli/commit/33da831))
- feat(cli): report --calls and report <run> call <id> (FOL-54 step 4) ([ddec975](https://github.com/foldrun-io/foldrun-cli/commit/ddec975))
- feat(cli): foldrun issues [show|ack|snooze|resolve|reopen] (FOL-54 step 3) ([537b994](https://github.com/foldrun-io/foldrun-cli/commit/537b994))
- feat(cli): runs shows credits charged (FOL-54) ([5b7d717](https://github.com/foldrun-io/foldrun-cli/commit/5b7d717))
- feat(cli): foldrun runs --outcome (FOL-54) ([df63a82](https://github.com/foldrun-io/foldrun-cli/commit/df63a82))
- feat(cli): foldrun check --to <ws> --online (FOL-58) ([002f82e](https://github.com/foldrun-io/foldrun-cli/commit/002f82e))
- feat(cli): foldrun account set deploy_block none|secrets|security (FOL-58) ([a74de7b](https://github.com/foldrun-io/foldrun-cli/commit/a74de7b))
- feat(cli): history restore says when the version fails today's checks (FOL-57) ([40ea73e](https://github.com/foldrun-io/foldrun-cli/commit/40ea73e))
- feat(cli): foldrun runs doctor <run-id> — the run doctor from a terminal (FOL-22) ([35ae8d0](https://github.com/foldrun-io/foldrun-cli/commit/35ae8d0))

### ci

- run directly in the CI VM as its runner user, not in a root container (FOL-62) (#34) ([daa7c65](https://github.com/foldrun-io/foldrun-cli/commit/daa7c65))
- run tests on the self-hosted ci runner (FOL-62) (#31) ([483c24c](https://github.com/foldrun-io/foldrun-cli/commit/483c24c))

### deps

- @foldrun/core ^2.5.0 — owner:, network_enforce, pause, stale/behaviour alerts, limits: repeat, telemetry ([a473820](https://github.com/foldrun-io/foldrun-cli/commit/a473820))

### docs

- sync checks.md (config/invalid-frontmatter) ([de2ee36](https://github.com/foldrun-io/foldrun-cli/commit/de2ee36))
- sync — limits: repeat and the behaviour alerts ([221a07d](https://github.com/foldrun-io/foldrun-cli/commit/221a07d))
- sync checks.md (what the platform's checks leave unread) ([de6674a](https://github.com/foldrun-io/foldrun-cli/commit/de6674a))
- sync the prompt-caching page ([6d1b33e](https://github.com/foldrun-io/foldrun-cli/commit/6d1b33e))
- sync (alerts:) ([b59cdc2](https://github.com/foldrun-io/foldrun-cli/commit/b59cdc2))
- sync (FOL-64, FOL-66) ([f7b0c02](https://github.com/foldrun-io/foldrun-cli/commit/f7b0c02))
- clearer team refusal text, team changes are browser-only (FOL-64) (#32) ([a5d2aef](https://github.com/foldrun-io/foldrun-cli/commit/a5d2aef))
- sync — model-named secrets (FOL-19) ([95a05a6](https://github.com/foldrun-io/foldrun-cli/commit/95a05a6))

## [2.2.0] — 2026-10-18

- feat(cli): report says each step's turns; observe shows turns and result sizes ([ee6069f](https://github.com/foldrun-io/foldrun-cli/commit/ee6069f))

### deps

- @foldrun/core ^2.3.0 ([b6a6833](https://github.com/foldrun-io/foldrun-cli/commit/b6a6833))

### docs

- sync — judge and draft through the translator (FOL-16) ([fa37d89](https://github.com/foldrun-io/foldrun-cli/commit/fa37d89))
- sync — model key onboarding step (FOL-15) ([7992f39](https://github.com/foldrun-io/foldrun-cli/commit/7992f39))
- sync — long results only spilled for agents that can read them ([e170c43](https://github.com/foldrun-io/foldrun-cli/commit/e170c43))
- sync — long tool results kept and previewed ([b44f8e1](https://github.com/foldrun-io/foldrun-cli/commit/b44f8e1))

## [2.1.0] — 2026-10-17

- feat(cli): report, usage and observe print the prompt-cache share ([673b1be](https://github.com/foldrun-io/foldrun-cli/commit/673b1be))
- fix(cli): a refused API version stops every command with what to install (FOL-41) ([9eac6dd](https://github.com/foldrun-io/foldrun-cli/commit/9eac6dd))

### deps

- @foldrun/core ^2.2.0 ([53d1736](https://github.com/foldrun-io/foldrun-cli/commit/53d1736))

### docs

- sync — fetch's per-page cap (FOL-28) ([26dab3b](https://github.com/foldrun-io/foldrun-cli/commit/26dab3b))

## [2.0.0] — 2026-10-17

### Breaking changes

- foldrun repo and keys create --for/--access are removed. (17cfc23)
- `foldrun repo ls` is gone (it was never deprecated)
- the `--for` flag is gone (it was never deprecated)
- the `--access` flag is gone (it was never deprecated)

- feat(cli)!: foldrun repo and keys create --for go with the platform's own git ([17cfc23](https://github.com/foldrun-io/foldrun-cli/commit/17cfc23))
- feat(restore): revisions by their full id; repo is deprecated ([32cb104](https://github.com/foldrun-io/foldrun-cli/commit/32cb104))
- feat(observe, report): start-up phases — a table per phase in observe --to, a start-up label per step (FOL-29) ([0d5feb6](https://github.com/foldrun-io/foldrun-cli/commit/0d5feb6))

### deps

- @foldrun/core ^2.0.0 ([2617f2f](https://github.com/foldrun-io/foldrun-cli/commit/2617f2f))

### docs

- sync — weighted turns between accounts ([119ab5c](https://github.com/foldrun-io/foldrun-cli/commit/119ab5c))
- sync — fair share, room to start, schedule spread ([5d4ca61](https://github.com/foldrun-io/foldrun-cli/commit/5d4ca61))
- sync — an account's own concurrency lowers its share, never raises it ([a72aa44](https://github.com/foldrun-io/foldrun-cli/commit/a72aa44))

### fix

- strip markdown from published links (FOL-45) (#29) ([1bccc49](https://github.com/foldrun-io/foldrun-cli/commit/1bccc49))

## [1.3.0] — 2026-10-17

- feat(check): frontmatter values from core's schema; a skill's missing description said once ([d2ff4ca](https://github.com/foldrun-io/foldrun-cli/commit/d2ff4ca))

### deps

- @foldrun/core ^1.4.0 — frontmatter values validated from core's schema ([4a83451](https://github.com/foldrun-io/foldrun-cli/commit/4a83451))

## [1.2.0] — 2026-10-17

### New in the public API

- the `--security` flag
- the `--rules` flag
- the `--fail-on` flag
- the `--rule` flag
- the `--changed` flag
- the `--base` flag
- the `--write-baseline` flag
- the `--no-baseline` flag

- fix(check): library findings at the account root, single-file subagents at their own path, -z for --changed ([4b4b43e](https://github.com/foldrun-io/foldrun-cli/commit/4b4b43e))
- feat(check): the security scanner, rule ids, --security, JSON/SARIF, ignores, baseline, --changed ([9d4f70f](https://github.com/foldrun-io/foldrun-cli/commit/9d4f70f))

### chore

- proprietary licence; repository private ([7da93e2](https://github.com/foldrun-io/foldrun-cli/commit/7da93e2))

### ci

- read foldrun-core with the App token (#25) ([6153d42](https://github.com/foldrun-io/foldrun-cli/commit/6153d42))

### deps

- @foldrun/core ^1.3.0, which the security scanner needs (#26) ([329c31e](https://github.com/foldrun-io/foldrun-cli/commit/329c31e))
- @foldrun/core ^1.3.0 — the scanner, with Codex's review fixes ([13a0488](https://github.com/foldrun-io/foldrun-cli/commit/13a0488))

### licence

- proprietary from this release; LICENSE clarified, lockfile matches (#24) ([1b05493](https://github.com/foldrun-io/foldrun-cli/commit/1b05493))

## [1.1.2] — 2026-10-16

### docs

- sync assistant page (network line) ([6dee78b](https://github.com/foldrun-io/foldrun-cli/commit/6dee78b))

## [1.1.1] — 2026-10-16

- build(deps-dev): bump typescript from 5.9.3 to 6.0.3 (#20) ([4530d06](https://github.com/foldrun-io/foldrun-cli/commit/4530d06))
- build(deps): bump actions/setup-node (#19) ([1f880a0](https://github.com/foldrun-io/foldrun-cli/commit/1f880a0))
- build(deps-dev): bump @types/node (#18) ([521487a](https://github.com/foldrun-io/foldrun-cli/commit/521487a))

### ci

- release — Dependabot's build(deps) commits are a patch, not a feature ([020b345](https://github.com/foldrun-io/foldrun-cli/commit/020b345))

## [1.1.0] — 2026-10-16

### New in the public API

- `foldrun agent network`
- `foldrun assistant`
- `foldrun assistant history`
- `foldrun secrets sites`
- the `--add` flag
- the `--remove` flag
- the `--conversation` flag
- the `--q` flag
- the `--site` flag
- the `--clear` flag

- agent network, secrets sites and --site — the sites a sandbox may reach, from the terminal ([b27740c](https://github.com/foldrun-io/foldrun-cli/commit/b27740c))

### ci

- npm ci, not npm install, in CI and the release ([d61cef3](https://github.com/foldrun-io/foldrun-cli/commit/d61cef3))

### deps

- @foldrun/core ^1.1.0 — the CLI's agent network uses @foldrun/core/network, new in 1.1.0 ([1196b3f](https://github.com/foldrun-io/foldrun-cli/commit/1196b3f))

### docs

- sync assistant ([163662a](https://github.com/foldrun-io/foldrun-cli/commit/163662a))
- sync tools (script tool arguments) ([2af12ce](https://github.com/foldrun-io/foldrun-cli/commit/2af12ce))
- sync the assistant's limits ([d9906db](https://github.com/foldrun-io/foldrun-cli/commit/d9906db))
- sync flows (on-fail) ([fb54668](https://github.com/foldrun-io/foldrun-cli/commit/fb54668))

### feat

- foldrun assistant history / show / rm, and --conversation to carry one on ([9399d48](https://github.com/foldrun-io/foldrun-cli/commit/9399d48))
- foldrun assistant creates a proposed workspace and shows tokens and the charge ([caa5464](https://github.com/foldrun-io/foldrun-cli/commit/caa5464))
- foldrun assistant (also foldrun ai) — the dashboard's assistant from a terminal ([34efe26](https://github.com/foldrun-io/foldrun-cli/commit/34efe26))

### fix assistant

- typecheck — the proposed workspace is passed in, not read from a variable ask() sets ([a0ec141](https://github.com/foldrun-io/foldrun-cli/commit/a0ec141))

## [1.0.0] — 2026-10-13

### New in the public API

- `foldrun hook ls`
- `foldrun hook add`
- `foldrun hook test`
- `foldrun hook rm`
- the `--runs` flag
- the `--on` flag
- the `--tool` flag
- the `--library` flag

### cli

- hook ls --to lists a deployed workspace's hooks; sync-docs runs only as a program ([118d714](https://github.com/foldrun-io/foldrun-cli/commit/118d714))
- foldrun api version shows your last 30 days and any deprecated route you still call ([495104b](https://github.com/foldrun-io/foldrun-cli/commit/495104b))
- nothing a platform sends can write escape sequences to your terminal ([4ec3c3e](https://github.com/foldrun-io/foldrun-cli/commit/4ec3c3e))
- platform text printed without escape sequences; the update notice needs a bare version ([059a30e](https://github.com/foldrun-io/foldrun-cli/commit/059a30e))
- foldrun changelog leads with the API — version, breaks, deprecations ([b5538c3](https://github.com/foldrun-io/foldrun-cli/commit/b5538c3))
- foldrun library ls|put|rm take hooks ([32d6006](https://github.com/foldrun-io/foldrun-cli/commit/32d6006))
- foldrun hook ls | add | test | rm, and hooks in foldrun check ([61a5f51](https://github.com/foldrun-io/foldrun-cli/commit/61a5f51))

### deps

- @foldrun/core ^1.0.0 ([b5fcb9d](https://github.com/foldrun-io/foldrun-cli/commit/b5fcb9d))

### docs

- sync state + state_key cookie seeding from foldrun-docs ([4e952b9](https://github.com/foldrun-io/foldrun-cli/commit/4e952b9))
- sync backups-and-restore from foldrun-docs (no nightly snapshot) ([ed0d32c](https://github.com/foldrun-io/foldrun-cli/commit/ed0d32c))

### release

- a CLI deprecation is a marker on its help line, not the word in a sentence ([a5ddbae](https://github.com/foldrun-io/foldrun-cli/commit/a5ddbae))
- same release.mjs as core — the first declared API lists no additions ([aa261fc](https://github.com/foldrun-io/foldrun-cli/commit/aa261fc))
- full SemVer 2.0.0 — the help is the public API, breaks found from it ([42b8d64](https://github.com/foldrun-io/foldrun-cli/commit/42b8d64))

## [0.9.0] — 2026-10-11

- build(deps-dev): bump @types/node from 22.20.2 to 26.6.4 (#15) ([891f4ed](https://github.com/foldrun-io/foldrun-cli/commit/891f4ed))
- flow hook prints a flow's webhook URL without rotating it; runtimes list apt: packages ([8138a74](https://github.com/foldrun-io/foldrun-cli/commit/8138a74))
- foldrun workspaces --json ([5948ccd](https://github.com/foldrun-io/foldrun-cli/commit/5948ccd))
- foldrun export / foldrun import — a workspace, flow or agent as a .zip (FOL-23) ([93d7029](https://github.com/foldrun-io/foldrun-cli/commit/93d7029))

### check

- error on an agent.md whose frontmatter has no opening --- ([be1ee5c](https://github.com/foldrun-io/foldrun-cli/commit/be1ee5c))

### cli

- a verb for every API route — workspaces show/new --platform, agent ls/new --platform/import --list, flow ls/new --platform, eval new, tool new --platform, source new, library new + memory kind, backups requests, status --history, team (read), stop/rerun --until, billing credit, approve --payload for wait: event; observe/triggers send days; docs synced ([47bfd73](https://github.com/foldrun-io/foldrun-cli/commit/47bfd73))
- foldrun new makes a blank workspace (--starter for the example); foldrun agent import <ws>/<agent> ([7cc3967](https://github.com/foldrun-io/foldrun-cli/commit/7cc3967))

### deps

- @modelcontextprotocol/sdk 1.32.1 (and sharp 0.35.5 in web) for new advisories ([b65b930](https://github.com/foldrun-io/foldrun-cli/commit/b65b930))

### docs

- sync tool.md body note from foldrun-docs ([a0b59f2](https://github.com/foldrun-io/foldrun-cli/commit/a0b59f2))
- sync judge: wording from foldrun-docs ([cc54349](https://github.com/foldrun-io/foldrun-cli/commit/cc54349))
- sync FOLDRUN_API_URL from foldrun-docs ([fbd8415](https://github.com/foldrun-io/foldrun-cli/commit/fbd8415))
- sync (automatic retries, web brings Read) ([b720ebe](https://github.com/foldrun-io/foldrun-cli/commit/b720ebe))
- sync (export carries a tool's run script) ([c6ca6ae](https://github.com/foldrun-io/foldrun-cli/commit/c6ca6ae))
- synced (flows: rescuer owes verify) ([b238575](https://github.com/foldrun-io/foldrun-cli/commit/b238575))
- synced (workspaces: engine files) ([2366869](https://github.com/foldrun-io/foldrun-cli/commit/2366869))
- sync flows.md (plain approval of an ask: gate) ([f3103d3](https://github.com/foldrun-io/foldrun-cli/commit/f3103d3))

### Docs sync

- the install tool ([d38a686](https://github.com/foldrun-io/foldrun-cli/commit/d38a686))
- system package snapshots ([29ed322](https://github.com/foldrun-io/foldrun-cli/commit/29ed322))

### flags

- foldrun flags — the account's feature flags, on or off and why (--json); docs synced ([cbf8a07](https://github.com/foldrun-io/foldrun-cli/commit/cbf8a07))

### foldrun account model

- show, set <provider> --key, remove ([b98da6e](https://github.com/foldrun-io/foldrun-cli/commit/b98da6e))

### foldrun import

- list what the zip held that is not imported ([3bd1835](https://github.com/foldrun-io/foldrun-cli/commit/3bd1835))

## [0.8.0] — 2026-10-03

- --help shows each verb exactly its options — `api --help` listed secrets' --kind (its text has "api (… Name: value"), `restore --help` listed nothing ([2c0a447](https://github.com/foldrun-io/foldrun-cli/commit/2c0a447))
- flow <unknown verb> names set, trigger, move-step, copy-step, paste and draft — the dispatcher had them since b87c9b5, the error's list did not ([bed1887](https://github.com/foldrun-io/foldrun-cli/commit/bed1887))
- flow draft on a pipe without --yes exits 1 — it printed "nothing saved" and returned 0 after a paid model call, so a script read an unsaved draft as done ([2cfc76f](https://github.com/foldrun-io/foldrun-cli/commit/2cfc76f))
- flow set to a value the step already has is "nothing to change" — core re-emits the managed lines at the top of the step, so the old next === raw test never fired and the reorder was written (a platform revision for no change) ([a3122ab](https://github.com/foldrun-io/foldrun-cli/commit/a3122ab))
- flow set refuses effort, timeout, retry, loop and max values core's rewriter would drop or clamp — timeout=15m deleted `timeout: 900` and exited 0, retry=abc wrote 0 ([8c55222](https://github.com/foldrun-io/foldrun-cli/commit/8c55222))

### credentials

- a Claude login token (CLAUDE_CODE_OAUTH_TOKEN, from claude setup-token) is accepted beside an API key; doctor says which a local run uses ([2c03143](https://github.com/foldrun-io/foldrun-cli/commit/2c03143))

### deps

- @foldrun/core ^0.6.0 — model credentials, docker script fixes, workspace/ prompts ([d9cc3cd](https://github.com/foldrun-io/foldrun-cli/commit/d9cc3cd))

### docs

- sync — a test run's later steps see its earlier steps' writes ([24bb26a](https://github.com/foldrun-io/foldrun-cli/commit/24bb26a))
- sync — local runs load no claude.ai connectors or on-disk MCP config ([8d3db4e](https://github.com/foldrun-io/foldrun-cli/commit/8d3db4e))

### e2e

- reads the account layout init makes, and skips without an API key instead of failing ([e3734ac](https://github.com/foldrun-io/foldrun-cli/commit/e3734ac))

### release automation

- every push to main keeps a "release X.Y.Z" pull request open; merging it publishes and tags ([9c12bb0](https://github.com/foldrun-io/foldrun-cli/commit/9c12bb0))

### release-pr

- approve the release pull request's own ci run — it waits for approval, and the required checks are its jobs ([f174f9a](https://github.com/foldrun-io/foldrun-cli/commit/f174f9a))

## [0.7.2] — 2026-10-02

The first 0.7 on npm. 0.7.0 and 0.7.1 were tagged but their release jobs
failed before publishing (a test that read the sibling core checkout, then
prepack's docs check with no docs checkout). The changes are listed under
0.7.0 below.

- sync-docs --check passes with no ../foldrun-docs when docs/ has pages — the release job has no docs checkout (private), and its prepack failed v0.7.1 unpublished ([c29e505](https://github.com/foldrun-io/foldrun-cli/commit/c29e505))

## [0.7.1] — 2026-10-02

0.7.0 was tagged but never reached npm: its release job failed on a test that
read the sibling core checkout. 0.7.1 is 0.7.0 with that test fixed; the
changes are listed under 0.7.0 below.

### report test

- core's wording through @foldrun/core, not the sibling checkout — the release job has no sibling, and v0.7.0 failed there unpublished ([f8ac942](https://github.com/foldrun-io/foldrun-cli/commit/f8ac942))

## [0.7.0] — 2026-10-02

- workspace/storage/ is the spelling the agent rules and the docs teach; check notes ../../ as info ([6e82932](https://github.com/foldrun-io/foldrun-cli/commit/6e82932))
- agent link / unlink in this folder: refuse a file that changed since it was read ([db8754e](https://github.com/foldrun-io/foldrun-cli/commit/db8754e))
- flow add / rm-step / dup-step in this folder: refuse a file that changed since it was read ([3821a2f](https://github.com/foldrun-io/foldrun-cli/commit/3821a2f))
- flow add / rm-step / dup-step --to: send expect, so a stale step number is refused ([b1d87a1](https://github.com/foldrun-io/foldrun-cli/commit/b1d87a1))
- foldrun audit; keys create --expires, keys rotate --grace, keys ls shows last use and expiry; docs synced ([6fbe1e5](https://github.com/foldrun-io/foldrun-cli/commit/6fbe1e5))
- foldrun webhooks deliveries|redeliver, foldrun notifications [set <category> on|off]; docs synced ([1383771](https://github.com/foldrun-io/foldrun-cli/commit/1383771))
- foldrun restore <ws> --to <commit|time|age> [--dry-run], foldrun backups [request], foldrun onboarding; docs synced ([07f5e42](https://github.com/foldrun-io/foldrun-cli/commit/07f5e42))
- invoke --inputs <set>: start a flow with a saved input set ([a46af98](https://github.com/foldrun-io/foldrun-cli/commit/a46af98))
- deploy sends the confirmed removals; workspaces rm takes only a real workspace ([82cf668](https://github.com/foldrun-io/foldrun-cli/commit/82cf668))
- foldrun answer / foldrun message; approvals lists questions agents are asking ([cc75007](https://github.com/foldrun-io/foldrun-cli/commit/cc75007))
- --help never runs a command; deploy names where it goes and asks before deleting ([d4cc7a0](https://github.com/foldrun-io/foldrun-cli/commit/d4cc7a0))
- login <site> never sends the platform key to the site; concurrency must be a number ([18ed05f](https://github.com/foldrun-io/foldrun-cli/commit/18ed05f))
- check reports agent schedule:; deploy prints warnings; docs synced ([3edf52d](https://github.com/foldrun-io/foldrun-cli/commit/3edf52d))
- coding-agent rules as Next.js writes them: a block in AGENTS.md, CLAUDE.md importing it, and the docs shipped in the package ([44922e5](https://github.com/foldrun-io/foldrun-cli/commit/44922e5))
- rerun, storage put/rm, keys create --workspaces, invoke --once: the developer-account verbs the API had and the terminal did not ([a73b8f7](https://github.com/foldrun-io/foldrun-cli/commit/a73b8f7))
- storage share/shares/unshare, account providers, triggers: the account's records a developer could only reach from the dashboard ([2fdfbe7](https://github.com/foldrun-io/foldrun-cli/commit/2fdfbe7))
- foldrun login <site>: find Playwright where laptops actually keep it ([ed6cad8](https://github.com/foldrun-io/foldrun-cli/commit/ed6cad8))
- foldrun login <site>: a browser window to sign in by hand, the session stored ([a834518](https://github.com/foldrun-io/foldrun-cli/commit/a834518))
- one line per tool call in the run stream: the completion carries the duration, an unfinished call flushes its start ([d84e305](https://github.com/foldrun-io/foldrun-cli/commit/d84e305))
- tool test, agent run, and check against what is deployed ([927d609](https://github.com/foldrun-io/foldrun-cli/commit/927d609))
- foldrun agent new, flow new, tool new: scaffolding inside a workspace ([e2ffc11](https://github.com/foldrun-io/foldrun-cli/commit/e2ffc11))
- See what is waiting for a person, decide it, and read a run whole ([16ac482](https://github.com/foldrun-io/foldrun-cli/commit/16ac482))
- check refuses a timezone the deploy would refuse ([6f7b4f9](https://github.com/foldrun-io/foldrun-cli/commit/6f7b4f9))
- --workspace names a workspace inside an account, and run and eval say which is missing ([df11a69](https://github.com/foldrun-io/foldrun-cli/commit/df11a69))

### An account folder

- init makes the shape the platform keeps, and every command reads it ([13f1959](https://github.com/foldrun-io/foldrun-cli/commit/13f1959))

### answer

- a bare --option is a usage error, not option 1 ([b41174c](https://github.com/foldrun-io/foldrun-cli/commit/b41174c))

### backups

- foldrun backups says whether each snapshot is encrypted ([23be08c](https://github.com/foldrun-io/foldrun-cli/commit/23be08c))

### check

- a pinned user_agent on engine chromium is compared with the platform's Chromium ([a1d877f](https://github.com/foldrun-io/foldrun-cli/commit/a1d877f))
- warn on a pinned user_agent behind the platform's Chrome and on web.browse.session:; version prints browser versions; docs synced ([72d4fdc](https://github.com/foldrun-io/foldrun-cli/commit/72d4fdc))
- limits: — an unknown key or unreadable count is an error, a tool not granted a warning; docs synced ([1b1c073](https://github.com/foldrun-io/foldrun-cli/commit/1b1c073))
- a tool's listed secrets are granted with it — drop the 'does not declare' error ([bc98caa](https://github.com/foldrun-io/foldrun-cli/commit/bc98caa))
- an agent granting a tool must declare the secrets its file lists ([2f0d654](https://github.com/foldrun-io/foldrun-cli/commit/2f0d654))
- subagents: names that are nothing, no description, no tools left ([3225583](https://github.com/foldrun-io/foldrun-cli/commit/3225583))
- retired tool names use core's sentence; docs: files and bash retired ([9ac770a](https://github.com/foldrun-io/foldrun-cli/commit/9ac770a))
- retired web names are errors; the platform's web tools are never missing; docs: built-ins by category ([c33f8e6](https://github.com/foldrun-io/foldrun-cli/commit/c33f8e6))
- an unknown agent is reported once, by core; bundled docs synced ([acf45f1](https://github.com/foldrun-io/foldrun-cli/commit/acf45f1))
- work out which agents hold an outward tool, and tell the flow lint ([faf8f42](https://github.com/foldrun-io/foldrun-cli/commit/faf8f42))
- refuse region:, currency:, units: and calendar: values that cannot be read ([a3ec961](https://github.com/foldrun-io/foldrun-cli/commit/a3ec961))
- a language: that is not a tag is said here first ([b54543b](https://github.com/foldrun-io/foldrun-cli/commit/b54543b))
- report a web_search:, web_fetch: or web_browse: value that cannot work ([6a7102f](https://github.com/foldrun-io/foldrun-cli/commit/6a7102f))

### cli

- foldrun flow rm-step <flow> --step <n|agent> ([726b88d](https://github.com/foldrun-io/foldrun-cli/commit/726b88d))
- an old error does not block flow add; no colour escapes off a terminal ([f4f1675](https://github.com/foldrun-io/foldrun-cli/commit/f4f1675))
- everything the platform does — canvas patterns, and the missing routes ([1bf5d3a](https://github.com/foldrun-io/foldrun-cli/commit/1bf5d3a))
- web is the only web tool; drop web_search, web_fetch, web_browse ([10840d2](https://github.com/foldrun-io/foldrun-cli/commit/10840d2))
- deploy reports the environments it caused to be built; foldrun runtimes ([e74798c](https://github.com/foldrun-io/foldrun-cli/commit/e74798c))
- web in check and the browse block it prints; docs synced ([ba021f3](https://github.com/foldrun-io/foldrun-cli/commit/ba021f3))
- run links open the run's own page; docs: the run page and mission control ([162db4e](https://github.com/foldrun-io/foldrun-cli/commit/162db4e))
- gallery help names the three web tools; docs synced ([18d916c](https://github.com/foldrun-io/foldrun-cli/commit/18d916c))

### CLI

- Foldrun-Version on every call, an Idempotency-Key per write (reused on its retry), one wait on 429 then a clear message; foldrun api spec [--out] ([db59223](https://github.com/foldrun-io/foldrun-cli/commit/db59223))

### deps

- lock claude-agent-sdk 0.3.285 (via core) ([3f0aacd](https://github.com/foldrun-io/foldrun-cli/commit/3f0aacd))

### docs

- synced — a Node program started through workspace/ is its own main module ([e2bc005](https://github.com/foldrun-io/foldrun-cli/commit/e2bc005))
- sync tools.md — web search site= is a domain ([a4c54d2](https://github.com/foldrun-io/foldrun-cli/commit/a4c54d2))
- sync api-usage (rate-limit exemptions) ([70668bf](https://github.com/foldrun-io/foldrun-cli/commit/70668bf))
- sync — Appearance (light, dark or system) ([a379d8f](https://github.com/foldrun-io/foldrun-cli/commit/a379d8f))
- sync flows.md (the flow canvas) ([1668f31](https://github.com/foldrun-io/foldrun-cli/commit/1668f31))
- sync billing — details, tax invoices, portal, dunning ([b0af763](https://github.com/foldrun-io/foldrun-cli/commit/b0af763))
- sync billing — admin levers, accountant export, your data ([5032eb3](https://github.com/foldrun-io/foldrun-cli/commit/5032eb3))
- sync — billing's bookkeeping rules, the webhook's event list ([55428a5](https://github.com/foldrun-io/foldrun-cli/commit/55428a5))
- sync (cli/authorize decision) ([1ae493c](https://github.com/foldrun-io/foldrun-cli/commit/1ae493c))
- sync from foldrun-docs (api.md audit corrections + 7 pages behind) ([8efe55c](https://github.com/foldrun-io/foldrun-cli/commit/8efe55c))
- synced (pause_when) ([68bb177](https://github.com/foldrun-io/foldrun-cli/commit/68bb177))
- web actions and who does them ([52e2ca4](https://github.com/foldrun-io/foldrun-cli/commit/52e2ca4))
- sync — web_search settings block ([9c73d09](https://github.com/foldrun-io/foldrun-cli/commit/9c73d09))
- sync — web_browse live view, obscura, cdp ([c96f430](https://github.com/foldrun-io/foldrun-cli/commit/c96f430))
- sync — web_browse agent-browser parity ([e3030ad](https://github.com/foldrun-io/foldrun-cli/commit/e3030ad))
- sync — click/check keyboard fallback ([1bc14e5](https://github.com/foldrun-io/foldrun-cli/commit/1bc14e5))
- sync — web_browse live sessions ([b525f3d](https://github.com/foldrun-io/foldrun-cli/commit/b525f3d))
- sync — web_browse version: ([e693880](https://github.com/foldrun-io/foldrun-cli/commit/e693880))
- sync — engine: chrome is real Chrome ([9a11fc4](https://github.com/foldrun-io/foldrun-cli/commit/9a11fc4))
- sync — gallery is the three web tools ([9b22d5c](https://github.com/foldrun-io/foldrun-cli/commit/9b22d5c))
- headless: false now opens a window ([ed3482e](https://github.com/foldrun-io/foldrun-cli/commit/ed3482e))
- browser pod flags need run-server --unsafe; headless: accepted, not acted on yet ([f7a2093](https://github.com/foldrun-io/foldrun-cli/commit/f7a2093))
- a gate holds its group; check warns on a shared number or a gap ([d6adec0](https://github.com/foldrun-io/foldrun-cli/commit/d6adec0))
- when: rows of, FOLDRUN_REPLY_FILE, options under [[flow:x]] ([fea8588](https://github.com/foldrun-io/foldrun-cli/commit/fea8588))
- bundle the 10 MB body limit ([b4f723f](https://github.com/foldrun-io/foldrun-cli/commit/b4f723f))

### docs synced

- api ([03c240a](https://github.com/foldrun-io/foldrun-cli/commit/03c240a))
- flows (canvas run overlay and controls) ([5de3bee](https://github.com/foldrun-io/foldrun-cli/commit/5de3bee))
- tools ([2f48cbe](https://github.com/foldrun-io/foldrun-cli/commit/2f48cbe))
- runs ([f09ca7c](https://github.com/foldrun-io/foldrun-cli/commit/f09ca7c))
- the canvas verbs and the new platform verbs ([22d25c3](https://github.com/foldrun-io/foldrun-cli/commit/22d25c3))
- deploy keeps what runs wrote ([c9d508c](https://github.com/foldrun-io/foldrun-cli/commit/c9d508c))
- vendor browser sessions ([95b4f02](https://github.com/foldrun-io/foldrun-cli/commit/95b4f02))

### every CLI delete asks first

- storage rm, unshare, source rm, secrets rm, keys revoke, workspaces rm ([8a844bb](https://github.com/foldrun-io/foldrun-cli/commit/8a844bb))

### flow dup-step

- the canvas's Duplicate from a terminal ([f66152e](https://github.com/foldrun-io/foldrun-cli/commit/f66152e))

### foldrun account

- the account's defaults, read and set ([6809b30](https://github.com/foldrun-io/foldrun-cli/commit/6809b30))

### foldrun billing

- the balance, and what the money went on ([cd4a51f](https://github.com/foldrun-io/foldrun-cli/commit/cd4a51f))

### foldrun guide

- init writes CLAUDE.md, pull and guide keep it current, a person's notes are never touched ([5d30bd9](https://github.com/foldrun-io/foldrun-cli/commit/5d30bd9))

### foldrun schedule

- what fires on a clock, and when it fires next ([7c575cf](https://github.com/foldrun-io/foldrun-cli/commit/7c575cf))

### foldrun stop

- kill a run in flight ([7761e9a](https://github.com/foldrun-io/foldrun-cli/commit/7761e9a))

### foldrun storage

- what the agents produced, from the terminal ([2a9b330](https://github.com/foldrun-io/foldrun-cli/commit/2a9b330))

### gallery

- foldrun gallery, and local runs find the platform's tools ([62efc43](https://github.com/foldrun-io/foldrun-cli/commit/62efc43))

### git hooks

- pre-push checks the pushed commit in a worktree, not the working tree; a failed archive is not a clean scan ([58ee63d](https://github.com/foldrun-io/foldrun-cli/commit/58ee63d))
- run pre-push checks without git's GIT_DIR ([1f85b5e](https://github.com/foldrun-io/foldrun-cli/commit/1f85b5e))
- take the repo's own .gitleaks.toml when it has one ([de28833](https://github.com/foldrun-io/foldrun-cli/commit/de28833))
- secrets, typecheck and tests before the push, not in CI ([981594a](https://github.com/foldrun-io/foldrun-cli/commit/981594a))

### guide

- the managed AGENTS.md block names flow show/add/rm-step, agent link, and tool-granted secrets ([6ca4f28](https://github.com/foldrun-io/foldrun-cli/commit/6ca4f28))

### keys create/rotate

- a replayed answer has no secret — say so instead of printing null ([c9f2be4](https://github.com/foldrun-io/foldrun-cli/commit/c9f2be4))

### keys rotate

- an already-rotated key's refusal names the command for its replacement; keys ls shows rotated → <id> ([2c4f5ce](https://github.com/foldrun-io/foldrun-cli/commit/2c4f5ce))

### login --engine chrome

- sign in with real Google Chrome when installed ([13ea088](https://github.com/foldrun-io/foldrun-cli/commit/13ea088))

### message

- --step picks one of several running steps; docs synced ([9a93110](https://github.com/foldrun-io/foldrun-cli/commit/9a93110))

### parity with the dashboard

- flow set/trigger/move-step/copy-step/paste/draft, history restore, library, find, changelog, preferences, api version, billing plans/plan/top-up/card, secrets clients + set --kind, connect --client, schedule tick, workspaces demo, report live, workspace vocabulary, repo rm-branch/mirror/mirror-now ([b87c9b5](https://github.com/foldrun-io/foldrun-cli/commit/b87c9b5))

### probe

- say why the model's turn stopped ([70e2d94](https://github.com/foldrun-io/foldrun-cli/commit/70e2d94))

### pull

- a folder tool comes down with its program ([ba5cc33](https://github.com/foldrun-io/foldrun-cli/commit/ba5cc33))

### put

- type the upload-url answer, so the typecheck passes again ([6bbe84f](https://github.com/foldrun-io/foldrun-cli/commit/6bbe84f))

### report

- a lost browser pod never let a reconnect "through"; one that reached the pod and closed again says so; tries numbered #1, #2 ([0a397d8](https://github.com/foldrun-io/foldrun-cli/commit/0a397d8))
- when the browser pod was lost under a slim step, a "tries:" line — slim (lost), then full, each with its cost ([63d0475](https://github.com/foldrun-io/foldrun-cli/commit/63d0475))
- each step's runner image and what happened to the browser pod under a slim step ([901215a](https://github.com/foldrun-io/foldrun-cli/commit/901215a))

### runs

- a filtered list asks each workspace for everything, not its newest twenty ([2ee143c](https://github.com/foldrun-io/foldrun-cli/commit/2ee143c))

### runs/report

- show a completed run's verdict, ⛔ for BLOCKED; --verdict filter ([9bdbcd2](https://github.com/foldrun-io/foldrun-cli/commit/9bdbcd2))

### share and providers --check

- send the JSON body as a string, as every other remoteCall does; the unknown-verb test names all six verbs ([8249a75](https://github.com/foldrun-io/foldrun-cli/commit/8249a75))

### status

- type fetchPlatformStatus's answer (typecheck failed in CI); docs synced ([4ee6fb0](https://github.com/foldrun-io/foldrun-cli/commit/4ee6fb0))

### status --platform

- the platform's status, each component and any live incident or maintenance, from the open /v1/status; plain status opens with the one-line verdict; docs synced (status, security, api, cli) ([bf1864c](https://github.com/foldrun-io/foldrun-cli/commit/bf1864c))

### storage put

- many files and whole folders, --into, presigned upload ([f32d53d](https://github.com/foldrun-io/foldrun-cli/commit/f32d53d))

### The CLI asks for core 0.5.0

- workspace/ spelling and the main-module preload ([546057c](https://github.com/foldrun-io/foldrun-cli/commit/546057c))

### version

- print the browsers the platform's runner image was built with; docs synced ([db30766](https://github.com/foldrun-io/foldrun-cli/commit/db30766))
- `foldrun version` (CLI, core, the platform's release and component shas; warns when the platform ships a newer CLI), `foldrun --version` offline, and a once-a-day notice in a terminal when X-Foldrun-Cli is newer; docs synced ([e943985](https://github.com/foldrun-io/foldrun-cli/commit/e943985))

### web_browse

- chrome and safari, the names people use ([75fd5ca](https://github.com/foldrun-io/foldrun-cli/commit/75fd5ca))

## [0.6.0] — 2026-09-15

- The CLI asks for the core it was written against ([5151460](https://github.com/foldrun-io/foldrun-cli/commit/5151460))
- gray-matter as a dev dependency: the e2e test reads frontmatter itself ([270deda](https://github.com/foldrun-io/foldrun-cli/commit/270deda))
- ci checks out the sibling core and links it, the way a checkout has it ([6993084](https://github.com/foldrun-io/foldrun-cli/commit/6993084))
- check fails on a flow option core refuses, not just warns ([63c0545](https://github.com/foldrun-io/foldrun-cli/commit/63c0545))
- NO_COLOR turns the escapes off ([9ffa571](https://github.com/foldrun-io/foldrun-cli/commit/9ffa571))
- a quiet run stream is reconnected, then given up on; a refused key says whose ([387564c](https://github.com/foldrun-io/foldrun-cli/commit/387564c))
- --url acts as the current account, and every remote command says which ([f080b60](https://github.com/foldrun-io/foldrun-cli/commit/f080b60))
- invoke --wait asks in 25-second pieces ([794880e](https://github.com/foldrun-io/foldrun-cli/commit/794880e))
- --test on run and invoke ([4f75235](https://github.com/foldrun-io/foldrun-cli/commit/4f75235))
- connect reuses the saved client; secrets status ([2262bd6](https://github.com/foldrun-io/foldrun-cli/commit/2262bd6))
- Bump the actions group with 3 updates (#1) ([e766085](https://github.com/foldrun-io/foldrun-cli/commit/e766085))

### foldrun doctor

- the path to the platform, one line per check ([f5d1dc8](https://github.com/foldrun-io/foldrun-cli/commit/f5d1dc8))

### invoke --wait

- report a failed run, not "HTTP 500" (#7) ([2d96b11](https://github.com/foldrun-io/foldrun-cli/commit/2d96b11))

### npm run typecheck

- the .mjs sources checked from their JSDoc ([1ec2b99](https://github.com/foldrun-io/foldrun-cli/commit/1ec2b99))

### README

- doctor in the command table ([8d1a489](https://github.com/foldrun-io/foldrun-cli/commit/8d1a489))

### the HTTP client

- a clock, the cause, a User-Agent, one retry ([19c510e](https://github.com/foldrun-io/foldrun-cli/commit/19c510e))

## [0.5.0] — 2026-09-09

### Added

- **`foldrun source`** — one workspace file on a platform, from the terminal:
  `ls [dir]`, `cat <path>`, `put <path>` (from `--file`, else stdin, with
  `--message` recorded on the revision), `mv`, `rm`. The same door the
  dashboard's editor uses, so every write is a revision with who and why.
  For a whole tree, `deploy`.
- **Named accounts.** A profile is one signed-in account on one platform.
  `foldrun accounts` lists every account signed in on this machine with the
  active one marked, `foldrun use <name>` switches, and `--profile <name>`
  acts as one for a single command. Two customers on the *same* platform
  used to overwrite each other, which made looking after several of them a
  matter of pasting `--token` every time.

### Changed

- **Credentials are an API key, and only that.** A claude.ai login sitting on
  the machine is no longer accepted as one: Anthropic does not allow products
  built on its Agent SDK to run on claude.ai subscriptions. Set
  `ANTHROPIC_API_KEY`, or give the agent its own `provider:`.

### Compatibility

- A credentials file written by 0.4.0 is read as it was and migrated on the
  next write, and the old per-URL map goes on being written — a machine that
  moves between versions is not signed out by the move.

## [0.4.0] — 2026-09-08

- depends on @foldrun/core 0.3.0 ([e544799](https://github.com/foldrun-io/foldrun-cli/commit/e544799))

### ignore the lockfile

- this package is installed, not deployed ([43eb1c0](https://github.com/foldrun-io/foldrun-cli/commit/43eb1c0))

### release

- only stage the lockfile when git tracks it ([dfd7689](https://github.com/foldrun-io/foldrun-cli/commit/dfd7689))
- publish by trusted publishing, not a stored token ([cf4807e](https://github.com/foldrun-io/foldrun-cli/commit/cf4807e))

### release engineering

- changelog, tagged releases, CI, and the community files ([1979795](https://github.com/foldrun-io/foldrun-cli/commit/1979795))

## [0.3.1] — 2026-09-07

- `init --from templates/<name>` resolves inside the installed
  `@foldrun/core` rather than relative to the caller, so a template works
  from any directory.

## [0.3.0] — 2026-09-07

- Depends on `@foldrun/core` 0.2.0.

## [0.2.3] — 2026-09-06

- Republished after the npm scope wipe; `0.1.x` and `0.2.0`–`0.2.2` are
  burned and cannot be reused.

## [0.2.0] — 2026-09-05

- `login`, `whoami` and `keys`: sign a machine in, see who it is, manage the
  account's API keys.

## [0.1.0] — 2026-09-05

First publish: `init`, `check`, `run`, `eval`, `probe`, `logs`, `secrets`,
`deploy`.

[0.3.1]: https://github.com/foldrun-io/foldrun-cli/releases/tag/v0.3.1
