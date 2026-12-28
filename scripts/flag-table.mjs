// Which --flags each command reads, worked out from the code, into src/flag-table.mjs.
//
//   node scripts/flag-table.mjs            write src/flag-table.mjs
//   node scripts/flag-table.mjs --check    exit 1 when it is not what the code says
//
// bin/foldrun.mjs refuses a flag that is not in the table (src/known-flags.mjs), so a flag missing here would stop
// a command that takes it. The reading therefore errs on the wide side: it follows every function the flags are
// handed to, whatever the verb, and adds every flag the command's help and docs/cli.md name. A flag too many is
// ignored as it always was; tests/cli-unknown-flags.test.ts fails when the file is behind the code.
//
// No parser: the sources keep one convention (a top-level function or const starts in column 0), and that is all
// this needs.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "src/flag-table.mjs");
const NAME = "[a-z][a-z0-9-]*";

/** The text between the parenthesis at `open` and the one that closes it. */
function inside(text, open) {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === "(") depth++;
    else if (text[i] === ")" && --depth === 0) return text.slice(open + 1, i);
  }
  return text.slice(open + 1);
}

/** Every top-level function and const of src/, by name. */
function units() {
  /** @type {Map<string, string>} */
  const all = new Map();
  for (const file of fs.readdirSync(path.join(ROOT, "src")).filter((f) => f.endsWith(".mjs") && f !== "flag-table.mjs")) {
    const text = fs.readFileSync(path.join(ROOT, "src", file), "utf8");
    const starts = [...text.matchAll(/^(?:export )?(?:(?:async )?function\*? ?|(?:const|let) )([A-Za-z_$][\w$]*)/gm)];
    starts.forEach((m, i) => {
      const body = text.slice(m.index, starts[i + 1]?.index ?? text.length);
      all.set(m[1], `${all.get(m[1]) ?? ""}\n${body}`);
    });
  }
  return all;
}

const FLAGS = String.raw`(?:\b[\w$]*[fF]lags[\w$]*\b)`;

/** The flags a piece of code reads, and the functions it hands the flags to. */
function readIn(body, all) {
  const reads = new Set();
  for (const m of body.matchAll(new RegExp(`${FLAGS}\\??\\.([a-z][a-z0-9]*)\\b(?!\\()`, "g"))) reads.add(m[1]);
  for (const m of body.matchAll(new RegExp(`${FLAGS}(?:\\?\\.)?\\[["'](${NAME})["']\\]`, "g"))) reads.add(m[1]);
  // flags[name], flags[`clear-${name}`]: the names are a list of strings in the same function, or one it uses.
  if (new RegExp(`${FLAGS}(?:\\?\\.)?\\[(?!["'])`).test(body)) {
    const lists = [body, ...[...new Set(body.match(/\b[A-Z][A-Z0-9_]*\b/g) ?? [])].map((w) => all.get(w) ?? "")].join("\n");
    const pair = `\\[\\s*"[^"]*"(?:,\\s*"[^"]*")*,?\\s*\\]`;
    const words = [...lists.matchAll(new RegExp(`\\[\\s*(?:"[^"]*"|${pair})(?:,\\s*(?:"[^"]*"|${pair}))*,?\\s*\\]`, "g"))]
      .flatMap(([list]) => [...list.matchAll(new RegExp(`"(${NAME})"`, "g"))].map((m) => m[1]));
    for (const w of words) reads.add(w);
    for (const [, before] of body.matchAll(new RegExp(`${FLAGS}\\[\`(${NAME}-)\\$\\{`, "g"))) for (const w of words) reads.add(before + w);
    for (const [, after] of body.matchAll(new RegExp(`${FLAGS}\\[\`\\$\\{[^}]*\\}(-${NAME})\``, "g"))) for (const w of words) reads.add(w + after);
  }
  // Object.keys(flags).some((f) => f === "name")
  for (const [line] of body.matchAll(new RegExp(`Object\\.keys\\(${FLAGS}\\)\\.some[^\\n]*`, "g"))) for (const m of line.matchAll(new RegExp(`=== "(${NAME})"`, "g"))) reads.add(m[1]);
  const calls = new Set();
  for (const m of body.matchAll(/([A-Za-z_$][\w$]*)\(/g)) {
    if (!all.has(m[1])) continue;
    if (new RegExp(FLAGS).test(inside(body, m.index + m[0].length - 1))) calls.add(m[1]);
  }
  return { reads, calls };
}

/** Flags named in some text. */
const named = (text) => [...text.matchAll(new RegExp(`(?<![\\w-])--(${NAME})`, "g"))].map((m) => m[1]);

export function flagTable({ debug = false } = {}) {
  const all = units();
  const run = all.get("run") ?? "";
  // One root per `case` group of run(): labels that fall through share it.
  /** @type {Map<string, string>} */
  const roots = new Map();
  let labels = [];
  for (const part of run.split(/^    (?=case |default:)/m).slice(1)) {
    const m = /^case "([a-z0-9-]+)":/.exec(part);
    if (!m) continue;
    labels.push(m[1]);
    const code = part.slice(m[0].length);
    if (!/\breturn\b|\bthrow\b/.test(code)) continue;
    // A command that is gone only says where its job went, whatever flags come with it.
    if (!/^\s*(\/\/.*\n\s*)*throw\b/.test(code)) for (const l of labels) roots.set(l, code);
    labels = [];
  }
  // What run() reads before the switch is every command's.
  const everyCommand = readIn(run.slice(0, run.indexOf("switch (command)")), all).reads;
  const memo = new Map();
  const of = (name) => memo.get(name) ?? memo.set(name, readIn(all.get(name), all)).get(name);
  const bin = fs.readFileSync(path.join(ROOT, "bin/foldrun.mjs"), "utf8");
  const help = bin.slice(bin.indexOf("const HELP"), bin.indexOf("const BOOLEAN_FLAGS"));
  const docs = fs.readFileSync(path.join(ROOT, "docs/cli.md"), "utf8");
  /** @type {Record<string, string[]>} */
  const table = {};
  const why = {};
  for (const [command, code] of [...roots].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const first = readIn(code, all);
    const reads = new Set([...everyCommand, ...first.reads]);
    const seen = new Set();
    const todo = [...first.calls];
    while (todo.length) {
      const f = todo.pop();
      if (seen.has(f) || f === "run") continue;
      seen.add(f);
      const got = of(f);
      for (const r of got.reads) reads.add(r);
      todo.push(...got.calls);
    }
    const said = new Set();
    const line = new RegExp(`\\b(?:foldrun(?: code)?|koder) ${command}\\b`);
    for (const l of [...help.split("\n"), ...docs.split("\n")]) {
      if (line.test(l)) named(l).forEach((f) => said.add(f));
      // "  --flag <x>    command, other command verb: what it does there; …"
      const opt = /^\s*((?:--\S+(?:\s+\/\s+)?)+)(?:\s"?<[^>]+>"?)?\s+(.*)$/.exec(l);
      if (opt && opt[2].split(";").some((cl) => cl.split(":")[0].split(",").some((x) => new RegExp(`^(?:the )?${command}(\\s|$)`).test(x.trim())))) named(opt[1]).forEach((f) => said.add(f));
    }
    if (debug) why[command] = { onlySaid: [...said].filter((f) => !reads.has(f)), functions: seen.size, reads: reads.size };
    table[command] = [...new Set([...reads, ...said])].sort();
  }
  // Named in help or the docs, wherever: never refused outright.
  const everywhere = new Set([...named(help), ...Object.values(table).flat()]);
  return { table, everywhere: [...everywhere].sort(), why };
}

export function render() {
  const { table, everywhere } = flagTable();
  const inTable = new Set(Object.values(table).flat());
  return [
    "// Written by scripts/flag-table.mjs from the code, the help and docs/cli.md. Do not edit: run it again.",
    "",
    "/** The flags each command reads or documents. @type {Readonly<Record<string, string>>} */",
    "export const FLAGS_BY_COMMAND = Object.freeze({",
    ...Object.entries(table).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v.join(" "))},`),
    "});",
    "",
    "/** Named in the help with no command that reads them found. */",
    `export const OTHER_FLAGS = ${JSON.stringify(everywhere.filter((f) => !inTable.has(f)).join(" "))};`,
    "",
  ].join("\n");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const text = render();
  if (process.argv.includes("--check")) {
    if (fs.readFileSync(OUT, "utf8") !== text) {
      console.error("src/flag-table.mjs is behind the code: node scripts/flag-table.mjs");
      process.exit(1);
    }
  } else fs.writeFileSync(OUT, text);
}
