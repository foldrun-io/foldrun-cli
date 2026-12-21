import { createHash } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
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
  const choices = list.sessions ?? [list.control];
  const initial = selector ? choices.find(s => s.sessionId === selector) : choices.length === 1 && choices[0];
  if (!initial?.sessionId) throw new Error(`Choose --session <id> from the live sessions: ${choices.map(s => s.sessionId).join(", ") || "none"}`);
  let epoch = initial.epoch;
  const { sessionId, generation, warning, creditsPerSec, remainingSec, maxAdditionalCredits } = initial;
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
  // Keep reading the stream during the fetch so a suspend or a newer
  // picture invalidates it. A refresh can supply geometry for the same bytes.
  let fetching;
  const fetchFrame = async pending => {
    try {
      const res = await api.jpeg(sessionId, AbortSignal.any([signal, pending.controller.signal]));
      const h = res.headers;
      if (res.status !== 200 || h.get("X-Foldrun-Live-Session") !== sessionId ||
          h.get("X-Foldrun-Live-Generation") !== String(generation)) throw Error();
      const bytes = Buffer.from(await res.arrayBuffer());
      if (signal.aborted || fetching !== pending) return;
      if (createHash("sha256").update(bytes).digest("hex").slice(0, 16) !== (pending.data.jpegDigest ?? pending.data.digest)) throw Error();
      fetching = undefined;
      frame = { ...pending.data, jpeg: bytes.toString("base64") };
      emit("frame", frame);
    } catch {
      if (!signal.aborted && fetching === pending) stop(new Error("Live JPEG unavailable or changed. Reconnect for a fresh frame."));
    }
  };
  const follow = (event, data) => {
    if (event === "done") return lost();
    if (signal.aborted || data.sessionId !== sessionId) return;
    if (event === "end" || event === "suspend" || data.generation !== generation) return lost();
    if (event === "control") {
      if (data.epoch < epoch) return;
      epoch = data.epoch;
      if (held && (data.epoch < held.epoch || (data.epoch === held.epoch && data.state === "claiming"))) return;
      if (held && (data.epoch !== held.epoch || data.state !== "held")) return lost();
      emit("status", data);
    }
    if (event === "frame" || event === "refresh") {
      const previous = fetching?.data ?? frame;
      const refresh = event === "refresh" && previous && previous.digest === data.digest;
      // Reuse launch details for identical pixels. Only the new capture can supply input geometry.
      if (refresh) data = { browser: previous.browser, engine: previous.engine, jpegDigest: previous.jpegDigest, ...data };
      const jpeg = event === "frame" ? data.jpeg : refresh && frame?.jpeg;
      frame = jpeg && { ...data, jpeg };
      if (frame) {
        fetching?.controller.abort();
        fetching = undefined;
        emit("frame", frame);
      } else if (fetching && refresh) {
        fetching.data = data;
      } else {
        fetching?.controller.abort();
        fetching = { data, controller: new AbortController() };
        void fetchFrame(fetching);
      }
    }
  };
  const heartbeat = async () => {
    try {
      const { control: next } = await api.control({ ...held, action: "renew" }, signal);
      if (!signal.aborted) {
        if (!next.mine || next.state !== "held" || next.epoch !== held.epoch || next.generation !== generation) return lost();
        emit("status", next);
        renew = setTimeout(heartbeat, Math.ceil(initial.renewMs ?? 5000));
      }
    } catch { if (!signal.aborted) lost(); }
  };
  process.on("SIGINT", interrupt);
  process.stdout.on("error", lost);
  try {
    pulse();
    const response = await api.stream(signal, sessionId, clientId);
    void readLiveEvents(response, follow, pulse).then(lost, lost);
    emit("status", initial);
    for await (const r of records()) {
      signal.throwIfAborted();
      if (!held && r?.action === "take") {
        // Finish an in-flight take even on interrupt so we can discard its grant.
        const claimEpoch = epoch + 1;
        let grant;
        try {
          ({ control: grant } = await api.control({ sessionId, generation, epoch, clientId, action: "take", acknowledged: true }));
        } catch (error) {
          // An unanswered POST may have granted control. Recover only our own grant for discard.
          const current = await api.status(clientId, sessionId).then(r => r.control).catch(() => null);
          if (current?.mine && current.sessionId === sessionId && current.generation === generation &&
              epoch <= claimEpoch && current.epoch === claimEpoch && current.controlId) {
            held = { sessionId, generation, epoch: claimEpoch, clientId, controlId: current.controlId };
          }
          throw error;
        }
        const claim = AbortSignal.any([signal, AbortSignal.timeout(10_000)]);
        for (;;) {
          if (grant.sessionId !== sessionId || grant.generation !== generation || grant.epoch !== claimEpoch || epoch > claimEpoch ||
              !grant.mine || !grant.controlId || (held && grant.controlId !== held.controlId) ||
              !["claiming", "held"].includes(grant.state)) throw new Error("Browser control unavailable");
          // A claiming grant can already be discarded, even if its idle ack races us.
          held = { sessionId, generation, epoch: grant.epoch, clientId, controlId: grant.controlId };
          claim.throwIfAborted();
          if (grant.state === "held") break;
          await sleep(150, undefined, { signal: claim });
          ({ control: grant } = await api.status(clientId, sessionId, claim));
        }
        epoch = Math.max(epoch, grant.epoch);
        firstSeq = grant.nextSeq ?? 1;
        renew = setTimeout(heartbeat, Math.ceil(initial.renewMs ?? 5000));
        emit("status", grant);
      } else if (held && r?.action === "release" && (r.mode === "handback" || r.mode === "discard")) {
        if (r.mode === "handback") {
          if (fetching || (uncertain && (!frame?.frameId || frame.frameId === uncertain))) throw Error("Wait for a fresh frame before handback");
          const questions = agentsOf(await api.run(signal)).flatMap(step => step.questions ?? []);
          question = questions.find(q => q.browser?.sessionId === sessionId && q.browser.generation === generation && !q.unanswered && q.answer == null)?.id;
          signal.throwIfAborted();
          handback = true;
        }
        break;
      } else if (held && r?.action === "input") {
        const { events, frameId, pageEpoch } = r;
        if (!frame || !frameId || frameId === uncertain || !Number.isSafeInteger(pageEpoch) || frameId !== frame.frameId || pageEpoch !== frame.pageEpoch) throw new Error("Use the current live frame");
        if (!Array.isArray(events) || !events.length || events.length > 32) throw new Error("Expected 1–32 input events");
        const body = JSON.stringify({ ...held, firstSeq, frameId, pageEpoch, events });
        if (Buffer.byteLength(body) > 16384) throw new Error("Oversized input batch");
        const receipt = await api.input(body, signal).catch(err => {
          if (err.status >= 400 && err.status < 500) throw new Error(`Input refused (HTTP ${err.status}). Check the current frame and control status.`);
          return null;
        });
        if (receipt && (!receipt.input?.batchId || receipt.input.accepted !== events.length || receipt.input.status !== "queued")) throw Error("Invalid input receipt");
        let ack;
        const until = Date.now() + 2300;
        while (!signal.aborted && (!ack || ack.outcome === "pending") && Date.now() < until) {
          await new Promise(resolve => setTimeout(resolve, 100));
          signal.throwIfAborted();
          ack = await api.status(clientId, sessionId, signal).then(r => r.control).catch(() => null);
          if (ack && (!ack.mine || ack.epoch !== held.epoch || ack.generation !== generation)) throw new Error("Browser control lost");
        }
        const applied = ack?.outcome === "applied" && ack.lastAck === firstSeq + events.length - 1;
        emit("ack", { outcome: applied ? "applied" : "outcome_unknown", lastAck: ack?.lastAck });
        if (applied) firstSeq += events.length;
        else {
          const { control: current } = await api.status(clientId, sessionId, signal);
          if (!current.mine || current.generation !== generation || current.epoch !== held.epoch || current.outcome === "pending" || !Number.isSafeInteger(current.nextSeq)) throw new Error("outcome_unknown · control stopped");
          // Discard even a newer picture seen during this batch. It may
          // predate the last event. Keep bytes only for a subsequent refresh.
          uncertain = frame?.frameId ?? frameId;
          fetching?.controller.abort();
          fetching = undefined;
          if (frame) frame = { digest: frame.digest, jpeg: frame.jpeg };
          firstSeq = current.nextSeq;
        }
      } else throw new Error("Expected action take, then input or release with mode handback or discard");
    }
    signal.throwIfAborted();
  } catch (error) {
    handback = false;
    // Destroying stdin can surface a premature-close error before the actual interruption.
    signal.throwIfAborted();
    throw error;
  } finally {
    clearTimeout(idle);
    clearTimeout(renew);
    ctrl.abort();
    try {
      if (held) {
        const mode = handback ? "handback" : "discard";
        // A lost reply can mean the owner already handed back. Confirm the
        // exact transition before answering, without issuing another release.
        let control = await api.control({ ...held, action: "release", mode }).then(r => r.control, error => {
          if (error.status >= 400 && error.status < 500) throw error;
          return null;
        });
        const end = Date.now() + 3000;
        let delay = 150;
        while ((!control || ["releasing", "held"].includes(control.state)) && Date.now() + delay < end) {
          await sleep(delay);
          const remaining = end - Date.now();
          if (remaining <= 0) break;
          delay = 150;
          control = await api.status(clientId, sessionId, AbortSignal.timeout(remaining)).then(r => r.control, error => {
            if (error.status >= 400 && error.status < 500 && ![408, 429].includes(error.status)) throw error;
            delay = Math.max(delay, error.retryAfterMs ?? (error.status === 429 ? 1000 : 0));
            if (Date.now() + delay >= end && (error.status === 429 || error.retryAfterMs)) throw error;
            return null;
          });
        }
        if (control?.sessionId !== sessionId || control.generation !== generation || control.epoch !== held.epoch + 1 ||
            control.state !== (handback ? "idle" : "closed")) throw Error("Browser release unconfirmed. Read control status.");
        if (handback && question) await api.answer({ question, handback: true });
        emit("status", { ...control, ...(handback && question && { question }) });
      }
    } finally {
      process.off("SIGINT", interrupt);
      process.stdout.off("error", lost);
    }
  }
  return 0;
}
