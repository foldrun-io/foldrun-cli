#!/usr/bin/env node
// cloudagent — CloudAgent's command, in the cloudagent package only (scripts/brand-package.mjs). The program is
// bin/koder.mjs, which an old `koder` command starts too: this says it was typed by its own name.
/** @type {any} */ (globalThis)[Symbol.for("cloudagent.typed")] = true;
await import("./koder.mjs");
