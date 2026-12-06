// How the pty tests type: a line ending in Enter is written as a person types it, the Enter its own key 30 ms
// later. koder reads an Enter that comes in the same read as text as part of a paste (a space, never a send), so a
// test that wrote "/quit\r" in one write while a turn still read the keys never left (5 Dec 2026: the reply
// streams, so "Done." shows before the turn has ended). Writes keep their order; nothing is written once the
// child's input is closed.
import type { ChildProcess } from "node:child_process";

export function typer(child: ChildProcess) {
  let queue: Promise<void> = Promise.resolve();
  // A write that was queued when the child was killed fails later with EPIPE, as an 'error' event on the
  // stream, not a throw: without a listener it ends the test run (6 Dec 2026, cli-code-session-3 on main).
  child.stdin?.on("error", () => {});
  const write = (s: string) => {
    const w = child.stdin;
    if (!w || w.destroyed || !w.writable) return;
    try {
      w.write(s);
    } catch {
      /* the child is gone */
    }
  };
  return (t: string) => {
    queue = queue.then(async () => {
      if (/^[^\r\n\x1b]+\r$/.test(t)) {
        write(t.slice(0, -1));
        await new Promise((r) => setTimeout(r, 30));
        write("\r");
      } else write(t);
    });
  };
}
