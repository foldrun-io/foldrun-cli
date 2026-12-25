// The person's turn in the browser window (browser_wait_for_person): the window comes to the front, a bar on the page
// says what they are asked to do and has a Done button, and what they do there is noticed. Until 25 Dec 2026 only a
// changed address counted: the window stayed behind Claude, its label said "done", and a person who had clicked and
// typed was told they had done nothing.
//
// The bar is drawn in the page, so the page can see it: it holds only what the person is asked to do. Nothing typed is
// ever read, only that something was typed.

import { spawn } from "node:child_process";

/** With nothing done for this long after a click or some typing, the turn is taken as over; longer while a field has
 *  the cursor (a code is being looked up). */
export const QUIET_MS = 30_000;
export const QUIET_FIELD_MS = 75_000;

/** Runs in the page. Draws the bar where it is not there and answers what the person did since it was first drawn. */
function turnInPage(/** @type {string} */ key, /** @type {string} */ who, /** @type {string} */ reason) {
  const w = /** @type {any} */ (globalThis);
  const { document } = w;
  let s = w[key];
  if (!s) {
    const state = { page: String(Math.random()), host: /** @type {any} */ (null), done: false, clicks: 0, typed: 0, sent: false, at: 0, off: () => {} };
    s = state;
    Object.defineProperty(w, key, { value: state, configurable: true });
    const did = (/** @type {any} */ e) => {
      if (!e.isTrusted || (state.host && e.composedPath().includes(state.host))) return;
      if (e.type === "pointerdown") state.clicks++;
      else if (e.type === "submit") { if (!state.at) return; state.sent = true; }
      else if (e.type === "keydown") { if (!/^(Shift|Control|Alt|Meta|CapsLock)$/.test(e.key)) state.typed++; }
      else state.typed++;
      state.at = performance.now();
    };
    // A frame of another site (a puzzle, a card form) keeps its clicks to itself: that it was entered is all there is.
    const left = () => { if (document.activeElement?.tagName === "IFRAME") { state.clicks++; state.at = performance.now(); } };
    const kinds = ["pointerdown", "keydown", "paste", "submit"];
    for (const k of kinds) w.addEventListener(k, did, true);
    w.addEventListener("blur", left);
    state.off = () => { for (const k of kinds) w.removeEventListener(k, did, true); w.removeEventListener("blur", left); };
  }
  if (!s.done && !s.host?.isConnected && document.documentElement instanceof w.HTMLHtmlElement) {
    const el = (/** @type {string} */ tag, /** @type {string} */ css, /** @type {string} */ text = "") => { const x = document.createElement(tag); x.style.cssText = css; x.textContent = text; return x; };
    const host = document.createElement("your-turn");
    host.style.cssText = "all:initial;position:fixed;left:0;right:0;top:12px;margin:0 auto;width:fit-content;z-index:2147483647;max-width:min(640px,calc(100vw - 24px));";
    const box = el("div", "display:flex;gap:14px;align-items:center;font:14px/1.45 -apple-system,'Segoe UI',system-ui,sans-serif;color:#fff;background:#111;border:1px solid #555;border-radius:12px;padding:10px 14px;box-shadow:0 6px 24px rgba(0,0,0,.35);");
    box.setAttribute("role", "status");
    const words = el("div", "min-width:0;overflow-wrap:anywhere;");
    words.append(el("b", "display:block;", `Your turn: ${reason}`), el("span", "color:#ccc;", `${who} waits. Press Done when you have finished.`));
    const button = el("button", "font:inherit;font-weight:600;color:#111;background:#fff;border:0;border-radius:8px;padding:7px 16px;cursor:pointer;flex:none;", "Done");
    button.addEventListener("click", (/** @type {any} */ e) => { if (!e.isTrusted) return; s.done = true; host.remove(); });
    box.append(words, button);
    host.attachShadow({ mode: "closed" }).append(box);
    document.documentElement.append(host);
    s.host = host;
  }
  const f = document.activeElement;
  const field = Boolean(f && (/^(INPUT|TEXTAREA|SELECT|IFRAME)$/.test(f.tagName) || f.isContentEditable));
  return { page: s.page, done: s.done, clicks: s.clicks, typed: s.typed, sent: s.sent, idle: s.at ? Math.round(performance.now() - s.at) : null, field };
}

/** The bar and what watched the page, gone, before the page is read. */
function turnOver(/** @type {string} */ key) {
  const w = /** @type {any} */ (globalThis);
  w[key]?.off();
  w[key]?.host?.remove();
  delete w[key];
  return true;
}

const oneLine = (/** @type {unknown} */ v, /** @type {number} */ max) => { const t = String(v ?? "").replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, " ").replace(/\s+/g, " ").trim(); return t.length > max ? `${t.slice(0, max - 1)}…` : t; };

/** The expressions the browser program evaluates. @param {string} key a new one each turn @param {string} who @param {unknown} reason */
export function turnScripts(key, who, reason) {
  const args = [key, oneLine(who, 40) || "The AI app", oneLine(reason, 200) || "your part"].map((a) => JSON.stringify(a)).join(", ");
  return { look: `(${turnInPage.toString()})(${args})`, end: `(${turnOver.toString()})(${JSON.stringify(key)})` };
}

/** @typedef {{ page: string, done: boolean, clicks: number, typed: number, sent: boolean, idle: number | null, field: boolean }} Turn */

/**
 * Whether what the person did reads as finished, and in which words; null while it does not.
 * @param {Turn | null} first @param {Turn | null} now
 */
export function turnDone(first, now) {
  if (!now) return null;
  if (now.done) return "the person pressed Done";
  if (now.sent && (now.idle ?? 0) >= 2_000) return "the person sent the form; if more is left for them, call this again";
  if (first && first.page !== now.page) return "the page loaded again after the person's part";
  if (now.idle !== null && now.idle >= (now.field ? QUIET_FIELD_MS : QUIET_MS)) return `${turnDid(now)}, then nothing for ${Math.round(now.idle / 1000)}s, so their part may be done. Judge by the page below; if it is not, call this again`;
  return null;
}

/** What they did, for a wait that ran out. @param {Turn | null} t */
export function turnDid(t) {
  if (!t) return "what the person did there could not be seen";
  const did = [...(t.clicks ? [`clicked ${t.clicks === 1 ? "once" : `${t.clicks} times`}`] : []), ...(t.typed ? ["typed"] : [])];
  return did.length ? `the person ${did.join(" and ")} in the window` : "the person has done nothing in the window yet";
}

/** How the window's Chrome is brought in front of the other programs, by its process; null where there is no way. */
export function raiseCommand(/** @type {number} */ pid, platform = process.platform) {
  if (platform === "darwin") {
    return { cmd: "osascript", args: ["-l", "JavaScript", "-e", `ObjC.import("AppKit"); const a = $.NSRunningApplication.runningApplicationWithProcessIdentifier(${pid}); a.unhide; a.activateWithOptions(3)`] };
  }
  if (platform !== "win32") return null;
  // Windows lets a program in the background not take the keyboard, but it may put a window on top of the others.
  return {
    cmd: "powershell",
    args: ["-NoProfile", "-NonInteractive", "-Command", `$ErrorActionPreference='Stop'
Add-Type -Namespace Turn -Name Win -MemberDefinition '[DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h); [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int how); [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int t, uint flags); [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);'
$h=(Get-Process -Id ${pid}).MainWindowHandle
if ($h -eq [IntPtr]::Zero) { exit 1 }
if ([Turn.Win]::IsIconic($h)) { [void][Turn.Win]::ShowWindow($h,9) }
[void][Turn.Win]::SetWindowPos($h,[IntPtr](-1),0,0,0,0,0x43)
[void][Turn.Win]::SetWindowPos($h,[IntPtr](-2),0,0,0,0,0x43)
[void][Turn.Win]::SetForegroundWindow($h)`],
  };
}

/** Runs it; true when it said it worked. Never fails, never waits longer than 10 s. */
export function raiseWindow(/** @type {number} */ pid, start = spawn) {
  const how = Number.isInteger(pid) && pid > 1 ? raiseCommand(pid) : null;
  if (!how) return Promise.resolve(false);
  return new Promise((resolve) => {
    try {
      const child = start(how.cmd, how.args, { stdio: "ignore", windowsHide: true, timeout: 10_000 });
      child.on("error", () => resolve(false));
      child.on("exit", (code) => resolve(code === 0));
    } catch { resolve(false); }
  });
}
