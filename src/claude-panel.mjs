// The status line under Claude Code's input box, drawn from the session JSON Claude Code writes to the status
// line's stdin (https://code.claude.com/docs/en/statusline) and the gateway's GET /v1/usage. After the script tester
// Ali (@AliHzSec) shared in the AI Agent course group on 15 Dec 2026 (bash + jq + curl), rebuilt in Node so it runs
// the same on Linux, macOS and Windows with nothing else installed. Every glyph is 7-bit ASCII so the layout
// survives any terminal, font or locale; NO_COLOR drops the colours too.
//
//   session: HackerOne GraphQL reports endpoint
//   Opus 5.5  medium  +think  -fast  via:foldrun  |  uptime:58m  api-wait:7m
//   ctx [######---------] 37%  149.6k/400k (max:1M)
//   week [##-------------] 12%  3d4h  |  month [######---------] 41%  17d22h
//   tokens in:149.6k  out:7.1k  cached:148.9k  |  cache cold  ttl:5m  hit:96%  requests:40
//   foldrun · Pro · 4,120 credits left · month 41%
//   repo:owner/app  |  PR #42 pending  |  dir:~/project/app
//
// Empty fields and groups are dropped. Groups are split by "  |  ", fields by two spaces.

import { displayWidth } from "./cells.mjs";

const BAR_WIDTH = 15;
/** The widest a row is drawn: Claude Code does not tell a status line the terminal's width. */
const WIDTH = 80;

/** @param {Record<string, string | undefined>} env */
function palette(env) {
  if (env.NO_COLOR) return { rst: "", bold: "", dim: "", val: "", white: "", red: "", green: "", yellow: "", cyan: "" };
  // Only the codes the CLI's terminal guard lets through (terminal.mjs OUR_SGR): faint for labels, bold for names,
  // the terminal's own colour for values (Codex).
  return { rst: "\x1b[0m", bold: "\x1b[1m", dim: "\x1b[2m", val: "", white: "\x1b[1m", red: "\x1b[31m", green: "\x1b[32m", yellow: "\x1b[33m", cyan: "\x1b[36m" };
}

const num = (/** @type {unknown} */ v) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && /^\d+(\.\d+)?$/.test(v) ? Number(v) : null);

/** 120500 → 120.5k, 300000 → 300k, 1000000 → 1M */
export function fmtTokens(/** @type {number} */ n) {
  const f = (/** @type {number} */ x, /** @type {string} */ u) => `${x.toFixed(1).replace(/\.0$/, "")}${u}`;
  return n >= 1e6 ? f(n / 1e6, "M") : n >= 1e3 ? f(n / 1e3, "k") : String(Math.round(n));
}

/** Seconds → "2d3h" / "3h40m" / "12m" / "45s" */
export function fmtSecs(/** @type {number} */ s) {
  s = Math.max(0, Math.floor(s));
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return d ? `${d}d${h}h` : h ? `${h}h${m}m` : m ? `${m}m` : `${s}s`;
}

/** Seconds left until an epoch (seconds) or ISO-8601 time; null when unknown or past. */
function secsUntil(/** @type {unknown} */ at, /** @type {number} */ now) {
  if (at === null || at === undefined || at === "") return null;
  const n = num(at);
  const ms = n !== null ? (n > 1e12 ? n : n * 1000) : Date.parse(String(at));
  if (!Number.isFinite(ms) || ms <= now) return null;
  return (ms - now) / 1000;
}

const clampPct = (/** @type {number} */ p) => Math.max(0, Math.min(100, Math.round(p)));

/** "500k" / "1M" / "200000" → tokens; null when unusable (under 100k reads as a mistake). */
function toTokens(/** @type {unknown} */ v) {
  const m = /^(\d+(?:\.\d+)?)([kKmM]?)$/.exec(String(v ?? "").trim());
  if (!m) return null;
  const n = Number(m[1]) * (m[2] === "" ? 1 : /k/i.test(m[2]) ? 1e3 : 1e6);
  return n >= 100_000 ? Math.round(n) : null;
}

/**
 * The window context_window.used_percentage counts against. Claude Code's percentage is of the auto-compact
 * window, which is not context_window_size: on a 1M model the default is 400k, so 100% means "compaction is due".
 * It does not send the window, so it is worked out: tokens × 100 / percent, snapped to the window set in the
 * settings, 200k, 400k or the full window when one is within the rounding of a whole-number percentage, else the
 * estimate itself to 1k (after Ali's script).
 */
export function compactWindow(/** @type {number} */ tokens, /** @type {number | null} */ pct, /** @type {number | null} */ configured, /** @type {number | null} */ size) {
  // Never more than the model holds (Codex): a 200k model at 1% is not a 400k window.
  const cap = size && size > 0 ? size : Infinity;
  if (pct === null || pct < 1) return configured && configured <= cap ? configured : null;
  const est = (tokens * 100) / pct;
  // A window fits when it gives back the percentage Claude Code sent, as Claude Code rounds it (Codex).
  const fits = (/** @type {number} */ c) => Math.round((tokens * 100) / c) === Math.round(pct);
  // A window set in the settings wins whenever the percentage allows it, then Claude Code's default 400k, so an
  // early 1% does not flip between windows (Codex).
  for (const c of [configured, 400_000]) if (c && c <= cap && fits(c)) return c;
  let best = 0, err = 1;
  for (const c of [configured, 200_000, 400_000, size]) {
    if (!c || c <= 0 || c > cap) continue;
    const e = Math.abs(est - c) / c;
    if (e < err) { err = e; best = c; }
  }
  return !fits(best || 1) ? Math.min(Math.round(est / 1000) * 1000, cap) : best;
}

/**
 * Every line of the panel. `session` is Claude Code's stdin JSON; `gatewayLine` the gateway's own one-line summary
 * (plan, credit left, key limits, notices), shown as given; `windows` the plan's or the key's usage windows from
 * GET /v1/usage (name, percent, resetsAt); `settings` Claude Code's settings.json, for the auto-compact window.
 * `brandName` turns the gateway's name into the one shown (CloudAgent's brand words cannot reach a word that sits
 * against a colour code, Codex). `keep` marks text that is data (a session's name, a path, a repo) so CloudAgent's brand words leave it as written.
 * @param {{ session: any, gatewayLine: string, windows?: { name: string, percent: number | null, resetsAt?: string }[], settings?: any, env?: Record<string, string | undefined>, home?: string, now?: number, keep?: (text: string) => string, brandName?: (name: string) => string }} o
 */
export function panelLines(o) {
  const env = o.env ?? {};
  const now = o.now ?? Date.now();
  const s = clean(o.session ?? {});
  const keep = o.keep ?? ((/** @type {string} */ t) => t);
  const str = (/** @type {unknown} */ v) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");
  const data = (/** @type {unknown} */ v) => { const t = str(v); return t ? keep(t) : ""; };
  const C = palette(env);
  const lines = [];
  /** @type {string[]} */ let groups = [];
  /** @type {string[]} */ let fields = [];
  const field = (/** @type {string} */ key, /** @type {unknown} */ value, color = C.val) => {
    if (value === null || value === undefined || value === "") return;
    fields.push(`${key ? `${C.dim}${key}:${C.rst}` : ""}${color}${value}${C.rst}`);
  };
  /** A title and its first value read as one unit: "PR #42", "cache warm". */
  const titled = (/** @type {string} */ title, /** @type {string} */ first) => fields.push(`${C.bold}${title}${C.rst} ${first}`);
  const group = () => { if (fields.length) groups.push(fields.join("  ")); fields = []; };
  // A row breaks between groups before it passes WIDTH visible columns, so an 80-column terminal cuts nothing (a
  // group longer than that alone, a long path, is cut by the terminal at its end) (Codex).
  const sep = `  ${C.dim}|${C.rst}  `;
  // In terminal cells: a CJK name or an emoji in a path takes two (Codex).
  const seen = (/** @type {string} */ t) => displayWidth(t.replace(/\x1b\[[0-9;]*m/g, "").replace(/[\u0001\u0002]/g, ""));
  const line = () => {
    group();
    let row = "";
    for (const g of groups) {
      if (row && seen(row) + 5 + seen(g) > WIDTH) { lines.push(row); row = g; }
      else row = row ? row + sep + g : g;
    }
    if (row) lines.push(row);
    groups = [];
  };
  const color = (/** @type {number} */ p) => (p < 50 ? C.green : p < 85 ? C.yellow : C.red);
  const bar = (/** @type {number} */ p) => {
    const filled = Math.round((p * BAR_WIDTH) / 100);
    return `${C.dim}[${color(p)}${"#".repeat(filled)}${C.rst}${C.dim}${"-".repeat(BAR_WIDTH - filled)}]${C.rst}`;
  };
  const gauge = (/** @type {string} */ name, /** @type {number | null} */ pct, /** @type {string} */ detail) => {
    if (pct === null) { titled(name, `${C.dim}[${"-".repeat(BAR_WIDTH)}] ${detail || "waiting"}${C.rst}`); return; }
    const p = clampPct(pct);
    titled(name, `${bar(p)} ${color(p)}${p}%${C.rst}`);
    if (detail) fields.push(`${C.val}${detail}${C.rst}`);
  };
  const short = (/** @type {unknown} */ v) => {
    const p = typeof v === "string" ? v : "";
    const home = o.home ?? "";
    if (!home || !p) return p;
    if (p === home) return "~";
    for (const sep of ["/", "\\"]) if (p.startsWith(home + sep)) return `~${sep}${p.slice(home.length + 1)}`;
    return p;
  };
  // The gateway's name, only when a gateway answered: the command's own words for no gateway, no key, another
  // service or none reachable name no gateway (Codex).
  const local = / · (?:no gateway set|no key set|this base URL is not|gateway not reachable|usage not available \()/.test(o.gatewayLine);
  const named = local ? "" : /^([^·]+?) · /.exec(o.gatewayLine)?.[1] ?? "";
  const brand = named && o.brandName ? o.brandName(named) : named;

  // session: on its own line, so the others never shift when a name appears mid-session.
  if (str(s.session_name)) field("session", ` ${data(s.session_name)}`, C.white);
  line();

  // What is running. Claude Code's cost.total_cost_usd is at the provider's list price, not what the gateway
  // charges, so it is left out: the gateway's own line below says what was spent.
  field("", data(s.model?.display_name) || data(s.model?.id) || "Unknown", C.white);
  field("", data(s.effort?.level));
  for (const [name, on] of /** @type {[string, unknown][]} */ ([["think", s.thinking?.enabled], ["fast", s.fast_mode]])) {
    if (on === true) field("", `+${name}`, C.green);
    else if (on === false) field("", `-${name}`, C.dim);
  }
  field("via", brand);
  group();
  const ms = (/** @type {unknown} */ v) => { const n = num(v); return n === null ? null : fmtSecs(n / 1000); };
  field("uptime", ms(s.cost?.total_duration_ms));
  field("api-wait", ms(s.cost?.total_api_duration_ms));
  line();

  // Room left: the context, then the plan's or the key's windows.
  const cw = s.context_window ?? {};
  const tokIn = num(cw.total_input_tokens);
  // What is in the context now is the last request's input (fresh, cache written, cache read); total_input_tokens
  // is the whole session's, for the tokens line (Codex). Without current_usage (before the first reply, an older
  // Claude Code) the bar shows the percentage alone.
  const cu = cw.current_usage && typeof cw.current_usage === "object" ? cw.current_usage : null;
  const inCtx = cu ? (num(cu.input_tokens) ?? 0) + (num(cu.cache_creation_input_tokens) ?? 0) + (num(cu.cache_read_input_tokens) ?? 0) : null;
  const ctxPct = num(cw.used_percentage);
  const size = num(cw.context_window_size);
  let detail = "";
  if (inCtx !== null && inCtx > 0) {
    const modelId = str(s.model?.id);
    // Settings may be kept under the model's plain name: without a "[1m]" or a "-YYYYMMDD" (Codex).
    const plain = modelId.replace(/\[[^\]]*\]$/, "").replace(/-\d{8}$/, "");
    const ms = o.settings?.modelSettings;
    const perModel = ms?.[modelId]?.autoCompactWindow ?? ms?.[plain]?.autoCompactWindow;
    const configured = toTokens(env.CLAUDE_CODE_AUTO_COMPACT_WINDOW) ?? toTokens(perModel ?? o.settings?.autoCompactWindow);
    const win = compactWindow(inCtx, ctxPct, configured, size);
    detail = fmtTokens(inCtx) + (win ? `/${fmtTokens(win)}` : "");
    if (size && size !== win) detail += ` ${C.dim}(max:${C.rst}${C.val}${fmtTokens(size)}${C.rst}${C.dim})${C.rst}`;
  }
  gauge("ctx", ctxPct, detail);
  line();
  // A claude.ai login's own windows, when Claude Code has them (not on a gateway key, but harmless to show).
  const rl = s.rate_limits ?? {};
  /** @type {{ name: string, percent: number | null, resetsAt?: unknown }[]} */
  const windows = [
    ...[["5h", rl.five_hour], ["7d", rl.seven_day]].map(([name, w]) => ({ name: /** @type {string} */ (name), percent: num(/** @type {any} */ (w)?.used_percentage), resetsAt: /** @type {any} */ (w)?.resets_at })),
    ...(o.windows ?? []),
  ];
  // Two windows a row at most (about 77 columns), so an 80-column terminal never cuts one off (Codex).
  let onRow = 0;
  for (const w of windows) {
    const p = num(w.percent);
    if (p === null) continue;
    if (onRow === 2) { line(); onRow = 0; }
    const left = secsUntil(w.resetsAt, now);
    gauge(String(w.name).replace(/[^\w.-]/g, "").slice(0, 12) || "plan", p, left === null ? "" : fmtSecs(left));
    group();
    onRow++;
  }
  line();

  // Tokens and the prompt cache.
  // Each count on its own: a turn read wholly from the cache has no fresh input but still has counts (Codex).
  const out = num(cw.total_output_tokens);
  const cached = num(cu?.cache_read_input_tokens);
  if ((tokIn ?? 0) > 0 || (out ?? 0) > 0 || (cached ?? 0) > 0) {
    titled("tokens", `${C.dim}in:${C.rst}${C.val}${fmtTokens(tokIn ?? 0)}${C.rst}`);
    if (out !== null) field("out", fmtTokens(out));
    if (cached !== null) field("cached", fmtTokens(cached));
  } else titled("tokens", `${C.dim}waiting${C.rst}`);
  group();
  const pc = s.prompt_cache;
  if (pc && typeof pc === "object") {
    if (pc.caching_observed === false) titled("cache", `${C.dim}not-observed${C.rst}`);
    else {
      // Claude Code updates `warm` only when it sends new data: cold once the expiry it gave has passed.
      const left = secsUntil(pc.expires_at, now);
      const warm = pc.warm === true && (pc.expires_at == null || left !== null);
      titled("cache", warm ? `${C.green}warm${C.rst}` : `${C.dim}cold${C.rst}`);
      field("ttl", str(pc.ttl));
      if (warm && left !== null) field("cold-in", left < 3600 && left >= 60 ? `${Math.floor(left / 60)}m${Math.floor(left % 60)}s` : fmtSecs(left));
      const hit = num(pc.hit_ratio);
      if (hit !== null) field("hit", `${Math.round(hit * 100)}%`);
      field("requests", str(pc.requests));
    }
  }
  line();

  // The gateway's own line: plan, credit left, the key's limits, route notices.
  // Broken at its own " · " fields past WIDTH, so a route notice at its end is never cut (Codex).
  if (o.gatewayLine) {
    // Rows after the first are indented two cells, so they read as the same line carried on.
    /** @type {string[]} */ const rows = [];
    let row = "";
    const put = (/** @type {string} */ t, /** @type {string} */ joint) => {
      if (row && seen(row) + seen(joint) + seen(t) > WIDTH) { rows.push(row); row = ""; }
      row = row ? `${row}${joint}${t}` : `${rows.length ? "  " : ""}${t}`;
    };
    // In the words it will be shown in (CloudAgent's), so it is measured as it will stand (Codex).
    const shown = o.brandName ? o.brandName(o.gatewayLine) : o.gatewayLine;
    for (const part of shown.split(" · ")) {
      // A field longer than a row is broken at its spaces.
      if (seen(part) + 2 > WIDTH) {
        part.split(" ").forEach((word, i) => put(word, i === 0 ? " · " : " "));
      } else put(part, " · ");
    }
    if (row) rows.push(row);
    lines.push(...rows);
  }

  // Where: repo, PR, folder (the path last, so a narrow terminal cuts only the path).
  const ws = s.workspace ?? {};
  if (str(ws.repo?.name)) field("repo", data(`${str(ws.repo.owner) ? `${str(ws.repo.owner)}/` : ""}${str(ws.repo.name)}`));
  field("worktree", data(ws.git_worktree));
  group();
  if (num(s.pr?.number) !== null) {
    const state = { approved: [C.green, "approved"], changes_requested: [C.red, "changes-requested"], pending: [C.yellow, "pending"], draft: [C.dim, "draft"] }[/** @type {string} */ (s.pr.review_state)];
    titled(s.pr.kind === "mr" ? "MR" : "PR", `${C.val}#${num(s.pr.number)}${C.rst}${state ? ` ${state[0]}${state[1]}${C.rst}` : ""}`);
  }
  group();
  const dir = str(ws.current_dir) || str(s.cwd);
  field("dir", data(short(dir)), C.cyan);
  group();
  // The root its own group, so a row may break between the two paths (Codex).
  if (str(ws.project_dir) && ws.project_dir !== dir) field("root", data(short(ws.project_dir)));
  line();

  return lines;
}

/** The session with every control character taken out of its strings: only printable text from it (names, paths,
 *  a repo) reaches the terminal, beside the panel's own colour codes. */
function clean(/** @type {any} */ v, depth = 0) {
  if (typeof v === "string") return v.replace(/[\u0000-\u001f\u007f-\u009f]/g, "").slice(0, 300);
  if (!v || typeof v !== "object" || depth > 6) return v;
  if (Array.isArray(v)) return v.map((x) => clean(x, depth + 1));
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clean(x, depth + 1)]));
}

/** Whether stdin carried a Claude Code session (not just `{session_id}` from a test or another caller). */
export const isSession = (/** @type {any} */ s) => Boolean(s && typeof s === "object" && s.model && typeof s.model === "object");
