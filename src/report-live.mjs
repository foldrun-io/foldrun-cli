import { agentsOf } from "./api-shapes.mjs";
import { createSseParser } from "./shared-session.mjs";

// The run stream carries the trail even when the page has stopped sending pictures.
export async function readLiveEvents(response, receive, pulse = () => {}) {
  if (!response.ok || !response.body || !/^text\/event-stream\b/i.test(response.headers.get("content-type") ?? "")) throw new Error("Live stream unavailable");
  const parser = createSseParser(({ event, data }) => receive(event, JSON.parse(data)));
  const decoder = new TextDecoder();
  const reader = response.body.getReader();
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return;
    pulse();
    parser.feed(decoder.decode(value, { stream: true }));
  }
}

export function browserTrail(agent, print) {
  const seen = new Map();
  return (run) => agentsOf(run).forEach((step, i) => {
    if (agent && step.agent !== agent) return;
    const events = step.events ?? [];
    const attempt = step.tryEventsFrom ?? 0;
    const last = seen.get(i);
    const { from, open } = last?.attempt === attempt ? last : { from: attempt, open: new Map() };
    if (events.length < from || (last && attempt < last.attempt)) return;
    seen.set(i, { attempt, from: events.length, open });
    for (const e of events.slice(from)) {
      const b = e.browser;
      let line;
      if (b?.kind === "browse.phase") {
        line = `${b.phase} ${b.edge} · ${b.ms} ms`;
        if (b.edge === "start") open.set(b.callId, { name: b.phase, at: Date.parse(e.t), nextUpdate: 1 });
        else open.delete(b.callId);
      } else if (b?.kind === "browser.memory") line = `memory pressure ≥${b.percent}% of ${b.limitBytes / 2 ** 30} GiB`;
      else if (b?.kind === "browser.oom") {
        open.clear();
        line = `the step ran out of memory${b.limitBytes ? ` (${b.limitBytes / 2 ** 30} GiB)` : ""} · unsaved changes may be lost`;
      } else if (["browser.crash", "browser.disconnect", "browse.timeout"].includes(b?.kind)) {
        open.delete(b.callId);
        line = `${b.kind} during ${b.phase} after ${b.ms} ms`;
      } else if (b?.kind === "browser.copy_out_lost" || (e.type === "error" && /^copy-out failed/.test(e.text) && events.some(ev => ev.browser))) {
        line = "copy-out failed · unsaved file changes were lost";
      }
      if (line) print(step.agent, line);
    }
    if (step.status === "running") for (const phase of open.values()) {
      const seconds = Math.floor((Date.now() - phase.at) / 1000);
      if (seconds >= phase.nextUpdate) {
        print(step.agent, `${phase.name} · ${seconds}s elapsed`);
        phase.nextUpdate = seconds + 10;
      }
    }
  });
}

// One bounded record per line. JSON.parse errors can include the user's text.
async function* records() {
  let tail = "";
  for await (const chunk of process.stdin.setEncoding("utf8")) {
    const lines = (tail + chunk).split("\n");
    tail = lines.pop() ?? "";
    if (tail.length > 16384) throw new Error("Oversized control record");
    for (const line of lines) {
      if (Buffer.byteLength(line) > 16384) throw new Error("Oversized control record");
      try { yield JSON.parse(line); } catch { throw new Error("Invalid control NDJSON"); }
    }
  }
  if (tail.trim()) throw new Error("Incomplete control NDJSON line");
}

export async function reportLiveControl(selector, api) {
  const clientId = crypto.randomUUID();
  const list = await api.status(clientId, selector);
  const choices = list.sessions ?? [list];
  const initial = selector ? choices.find(s => s.session === selector) : choices.length === 1 && choices[0];
  if (!initial?.session) throw new Error(`Choose --session <id> from the live sessions: ${choices.map(s => s.session).join(", ") || "none"}`);
  const { session, generation, epoch, warning, creditsPerSec, remainingSec, maxAdditionalCredits } = initial;
  if (!warning || ![creditsPerSec, remainingSec, maxAdditionalCredits].every(Number.isFinite)) throw new Error("Missing browser warning or cost");
  console.error(`${warning}\n${creditsPerSec} credits/s · ${remainingSec}s left · at most ${maxAdditionalCredits} additional credits`);
  if (process.stdin.isTTY) throw new Error("Pipe control NDJSON on stdin to prevent terminal echo");
  const ctrl = new AbortController();
  const { signal } = ctrl;
  let held, frame, renew, idle, question, uncertain, firstSeq = 1, handback = false;
  const stop = (reason) => { ctrl.abort(reason); process.stdin.destroy(); };
  const interrupt = () => stop(new Error("Browser control interrupted"));
  const lost = () => stop(new Error("Browser stream lost"));
  const emit = (type, data) => {
    const { controlId, clientId, ...safe } = data;
    if (process.stdout.writableLength > 4 * 1024 * 1024) return lost();
    process.stdout.write(JSON.stringify({ ...safe, type }) + "\n");
  };
  const pulse = () => { clearTimeout(idle); idle = setTimeout(lost, 35_000); };
  const follow = (event, data) => {
    if (event === "done") return lost();
    if (signal.aborted || data.session !== session) return;
    if (event === "end" || event === "suspend" || data.generation !== generation) return lost();
    if (event === "control") {
      if (held && (data.epoch < held.epoch || (data.epoch === held.epoch && data.state === "claiming"))) return;
      if (held && (data.epoch !== held.epoch || data.state !== "held")) return lost();
      emit("status", data);
    }
    if (event === "frame" || event === "refresh") {
      const jpeg = event === "frame" ? data.jpeg : frame?.digest === data.digest && frame?.jpeg;
      frame = jpeg && { ...data, jpeg };
      if (frame) emit("frame", frame);
    }
  };
  const heartbeat = async () => {
    try {
      const next = await api.control({ ...held, action: "renew" }, signal);
      if (!signal.aborted) {
        if (!next.mine || next.state !== "held" || next.epoch !== held.epoch || next.generation !== generation) return lost();
        emit("status", next);
        renew = setTimeout(heartbeat, 5000);
      }
    } catch { if (!signal.aborted) lost(); }
  };
  process.on("SIGINT", interrupt);
  process.stdout.on("error", lost);
  try {
    pulse();
    const response = await api.stream(signal, session);
    void readLiveEvents(response, follow, pulse).then(lost, lost);
    emit("status", initial);
    for await (const r of records()) {
      signal.throwIfAborted();
      if (!held && r?.type === "take") {
        // Finish an in-flight take even on interrupt so we can discard its grant.
        const grant = await api.control({ session, generation, epoch, clientId, action: "take", acknowledged: true });
        if (!grant.mine || !grant.controlId || grant.state !== "held") throw new Error("Browser control unavailable");
        held = { session, generation, epoch: grant.epoch, clientId, controlId: grant.controlId };
        signal.throwIfAborted();
        firstSeq = grant.nextSeq ?? 1;
        renew = setTimeout(heartbeat, 5000);
        emit("status", grant);
      } else if (held && (r?.type === "handback" || r?.type === "discard")) {
        if (r.type === "handback") {
          const questions = agentsOf(await api.run(signal)).flatMap(step => step.questions ?? []);
          question = questions.find(q => q.browser?.session === session && q.browser.generation === generation && !q.unanswered && q.answer == null)?.id;
          signal.throwIfAborted();
          handback = true;
        }
        break;
      } else if (held && r?.type === "input") {
        const { events, frameId, pageEpoch } = r;
        if (!frame || !frameId || frameId === uncertain || !Number.isSafeInteger(pageEpoch) || frameId !== frame.frameId || pageEpoch !== frame.pageEpoch) throw new Error("Use the current live frame");
        if (!Array.isArray(events) || !events.length || events.length > 32) throw new Error("Expected 1–32 input events");
        const body = JSON.stringify({ ...held, firstSeq, frameId, pageEpoch, events });
        if (Buffer.byteLength(body) > 16384) throw new Error("Oversized input batch");
        let ack = await api.input(body, signal, clientId).catch(err => {
          if (err.status >= 400 && err.status < 500) throw new Error(`Input refused (HTTP ${err.status}). Check the current frame and control status.`);
          return null;
        });
        const until = Date.now() + 2000;
        while (!signal.aborted && (!ack || ack.outcome === "pending") && Date.now() < until) {
          await new Promise(resolve => setTimeout(resolve, 100));
          signal.throwIfAborted();
          ack = await api.status(clientId, session, signal).catch(() => null);
          if (ack && (!ack.mine || ack.epoch !== held.epoch || ack.generation !== generation)) throw new Error("Browser control lost");
        }
        const applied = ack?.outcome === "applied" && ack.lastAck === firstSeq + events.length - 1;
        emit("ack", { outcome: applied ? "applied" : "outcome_unknown", lastAck: ack?.lastAck });
        if (applied) firstSeq += events.length;
        else {
          const current = await api.status(clientId, session, signal);
          if (!current.mine || current.generation !== generation || current.epoch !== held.epoch || current.outcome === "pending" || !Number.isSafeInteger(current.nextSeq)) throw new Error("outcome_unknown · control stopped");
          uncertain = frameId;
          firstSeq = current.nextSeq;
        }
      } else throw new Error("Expected take, then input, handback or discard");
    }
    signal.throwIfAborted();
  } finally {
    clearTimeout(idle);
    clearTimeout(renew);
    ctrl.abort();
    try {
      if (handback && question) {
        // The answer route obtains the release acknowledgement before resuming this ask.
        await api.answer({ question, handback: true, clientId, controlId: held.controlId, epoch: held.epoch });
        emit("status", { session, state: "idle", question });
      } else if (held) emit("status", await api.control({ ...held, action: "release", discard: !handback }));
    } finally {
      process.off("SIGINT", interrupt);
      process.stdout.off("error", lost);
    }
  }
  return 0;
}
