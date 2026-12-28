// @ts-check
// A response body, read under the signal that may end it.
//
// On Node 22 a fetch with `redirect: "error"` can lose its signal: once the garbage collector has run after the headers
// came, abort() no longer reaches a body that has stopped, and the read waits for ever (measured 28 Dec 2026: 12 of 12 on
// 22.24, none on 24 or 26). So the read itself listens to the signal here, and the body is let go.

/**
 * One read, ended by the signal whatever fetch does with it.
 * @template T
 * @param {{ read: () => Promise<T>, cancel: (reason?: unknown) => Promise<void> }} reader
 * @param {AbortSignal} signal
 * @returns {Promise<T>}
 */
export function readUnder(reader, signal) {
  return new Promise((resolve, reject) => {
    const stop = () => {
      signal.removeEventListener("abort", stop);
      reject(signal.reason);
      reader.cancel(signal.reason).catch(() => {});
    };
    if (signal.aborted) return stop();
    signal.addEventListener("abort", stop);
    reader.read().then(
      (v) => (signal.removeEventListener("abort", stop), resolve(v)),
      (e) => (signal.removeEventListener("abort", stop), reject(e)),
    );
  });
}

/**
 * Every chunk of a body, until its end or the signal.
 * @param {ReadableStream<Uint8Array>} body
 * @param {AbortSignal} signal
 */
export async function* bodyChunks(body, signal) {
  const reader = body.getReader();
  let done = false;
  try {
    for (;;) {
      const r = await readUnder(reader, signal);
      if (r.done) return void (done = true);
      yield r.value;
    }
  } finally {
    if (!done) reader.cancel().catch(() => {});
  }
}
