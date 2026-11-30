// The one place that decides whether a test may open a pseudo-terminal.
//
// A pty test drives the CLI through python3's pty, as a person at a keyboard
// would. Where nobody has a terminal (a git hook, an agent's shell, cron) such
// a test has hung for an hour, because the session it starts waits on a
// terminal that never answers. So every pty test asks `hasPty`, and a guard
// test (pty-guard.test.ts) fails any test file that opens a pty without it.
//
// A real terminal is: stdin and stdout both a TTY, or — for a git hook run
// from a terminal, whose stdin is git's pipe — a controlling terminal that
// /dev/tty opens. CI has neither, and runs the pty tests anyway.
import { spawnSync } from "node:child_process";
import fs from "node:fs";

/** python3 can give a child a pty (not on Windows). */
export const hasPython = spawnSync("python3", ["-c", "import pty"]).status === 0 && process.platform !== "win32";

/** Is a person's terminal here? CI counts: it runs the pty tests. */
export function hasTerminal(env: NodeJS.ProcessEnv = process.env, stdinTty = process.stdin.isTTY, stdoutTty = process.stdout.isTTY): boolean {
  if (env.CI) return true;
  if (stdinTty && stdoutTty) return true;
  try {
    fs.closeSync(fs.openSync("/dev/tty", "r"));
    return true;
  } catch {
    return false;
  }
}

/** Why the pty tests are skipped here, or false when they run. */
export const ptySkipReason: string | false = !hasPython ? "needs python3's pty" : !hasTerminal() ? "needs a terminal (none here; CI runs it)" : false;

/** The pty tests may run. Every pty test gates on this, never on its own probe. */
export const hasPty = ptySkipReason === false;
