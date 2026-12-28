# cloudagent

CloudAgent's command line. `cloudagent` alone opens a coding agent in your
terminal; `cloudagent <verb>` is the rest of the platform: write agents and
flows as folders of markdown, check them, run them, deploy them.

The site's own installer needs no npm registry:

```sh
curl -fsSL https://cloudagent.ir/install.sh | sh      # macOS, Linux
irm https://cloudagent.ir/install.ps1 | iex           # Windows PowerShell
```

From npm: `npm install -g cloudagent`. Node.js 22 or newer.

```sh
cloudagent login          # approve this computer in the browser, once
cloudagent                # the coding agent, in this folder
cloudagent -p "fix the failing test"

cloudagent init my-desk   # a folder for your agents and flows
cloudagent check          # free: no model calls
cloudagent deploy
```

`koder` is a second name for the same command. `cloudagent --help` lists
every verb and flag, and `cloudagent docs` prints the documentation this
version ships with. In a script or CI, set `KODER_TOKEN` (an API key) and
`KODER_URL` instead of signing in.

It updates itself once a day; `cloudagent update --auto off` stops that.

- Documentation: https://docs.cloudagent.ir
- Help: https://cloudagent.ir/contact/

## Licence

Source-available under the Functional Source License 1.1, Apache 2.0 future
licence (`FSL-1.1-ALv2`): see [LICENSING.md](LICENSING.md).
