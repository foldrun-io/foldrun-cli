// Plan every grant before changing a file. Two agents can share a program,
// but two different programs cannot occupy the same workspace tool name.
import { isUtf8 } from "node:buffer";
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { frontmatterOf, readAuthoredFrontmatter } from "@foldrun/core/frontmatter-read";
import { flowCommandPaths, globMatcher, LIBRARY_TEXT_EXT, parseFlow, platform } from "@foldrun/core";
import yaml from "js-yaml";
import { isRuntimeTool, PROVIDER_SDK_TOOLS, toolDenials } from "@foldrun/core/tool-names";
import { accountWorkspacesDir, listWorkspaceDirs } from "@foldrun/core/layout";
import { SUBAGENT_IMPORT_DIRS } from "@foldrun/core/kinds";

function regular(file, root) {
  const real = fs.realpathSync(file);
  if (real !== file || !real.startsWith(root + path.sep) || !fs.statSync(real).isFile()) {
    throw new Error(`expected a regular file under ${root}: ${file}`);
  }
  return real;
}

function originComment(rel) {
  return "# foldrun extract source: " + JSON.stringify("library/scripts/" + rel);
}

function toolDefinitions(root) {
  const dir = path.join(root, "tools");
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const folder = entry.isDirectory();
    if (!folder && !entry.name.endsWith(".md")) return [];
    const file = path.join(dir, entry.name, ...(folder ? ["tool.md"] : []));
    if (!fs.existsSync(file)) return [];
    const data = readAuthoredFrontmatter(fs.readFileSync(regular(file, dir), "utf8")).data;
    const programs = typeof data.command === "string" && !data.url
      ? [data.command, ...(Array.isArray(data.args) ? data.args : [])].filter(arg => typeof arg === "string")
      : typeof data.run === "string" ? [data.run] : [];
    return [{ file, folder, mcp: typeof data.command === "string" && !data.url, name: data.name || (folder ? entry.name : path.parse(entry.name).name), run: data.run, programs }];
  });
}

function flowSources(workspace) {
  const dir = path.join(workspace, "flows");
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    if (entry.isSymbolicLink() && entry.name.endsWith(".md")) throw new Error(`inspect the linked flow before moving its programs: ${path.join(dir, entry.name)}`);
    if (!entry.isFile() || !entry.name.endsWith(".md")) return [];
    const file = path.join(dir, entry.name);
    return [{ file, text: fs.readFileSync(regular(file, dir), "utf8") }];
  });
}

function scopedPath(raw) {
  return raw.replace(/^project\//, "workspace/").replace(/^organization\//, "account/");
}

function referencedFile(token, cwd, workspace, library) {
  const rel = scopedPath(path.normalize(token).replace(/^\/(?=(?:project|workspace|library)\/)/, ""));
  if (token.startsWith("/library/")) return path.resolve(library, rel.slice(8));
  if (rel.startsWith("workspace/")) return path.resolve(workspace, rel.slice(10));
  if (rel.startsWith("account/")) return path.resolve(library, rel.slice(8));
  if (rel.startsWith("library/")) return path.resolve(library, "scripts", rel.slice(8));
  if (rel.startsWith("shared/")) return path.resolve(workspace, "scripts", rel.slice(7));
  return path.resolve(cwd, rel);
}

function flowUsing(flows, source, workspace, library) {
  const projectPath = path.relative(workspace, source);
  return flows.find(flow => parseFlow(flow.file, flow.text).steps.some(step => {
    if (!projectPath.startsWith("../") && step.inputs?.some(pattern => globMatcher(pattern)(projectPath))) return true;
    const paths = flowCommandPaths(step, true);
    // Also check the expanded path before cd and ".." are normalized. If
    // quoting is ambiguous, keeping the original program is the safe choice.
    const pwd = /\$(?:PWD\b|\{PWD\})/g;
    if (step.run?.includes("$") || step.verify?.includes("$")) {
      paths.push(...flowCommandPaths({ ...step, run: step.run?.replace(pwd, "."), verify: step.verify?.replace(pwd, ".") }, true));
    }
    const cwd = path.join(workspace, "agents", step.agent);
    return paths.some(token => referencedFile(token.replace(/(^|\/)--?[\w-]+=/, "$1"), cwd, workspace, library) === source);
  }));
}

function programFor(run, agent, workspace, library, objectEntry) {
  run = run.trim();
  if (objectEntry && run.startsWith("./")) {
    const rel = path.normalize(run);
    const file = path.resolve(agent, rel);
    if (file.startsWith(agent + path.sep)) {
      if (/^(agent|SKILL|tool)\.md$/.test(path.basename(file))) throw new Error(`cannot move an identity file as a program: ${rel}`);
      return { file: regular(file, agent), sharedLibrary: false, skillHelper: rel.startsWith("skills/") };
    }
    return programFor(rel, agent, workspace, library, objectEntry);
  }
  run = scopedPath(run.replace(/^(?:\.\/)+/, ""));
  if (/^(workspace|account)\/tools\//.test(run)) {
    const base = run.startsWith("account/") ? library : workspace;
    const file = path.resolve(base, run.slice(run.indexOf("/") + 1));
    return { file: regular(file, path.join(base, "tools")), sharedLibrary: base === library, keepProgram: true };
  }
  const local = path.join(agent, "scripts");
  const shared = path.join(workspace, "scripts");
  const account = path.join(library, "scripts");
  /** @type {[string, string[]][]} */
  const roots = [
    ["workspace/scripts/", [shared]], ["shared/", [shared]],
    ["account/scripts/", [account]], ["library/", [account]],
    ["scripts/", [local]],
    ["workspace/skills/", [path.join(workspace, "skills")]],
    ["account/skills/", [path.join(library, "skills")]],
  ];
  const [prefix, dirs] = roots.find(([prefix]) => run.startsWith(prefix)) ??
    ["", objectEntry ? [agent, local, shared, account] : [local, shared, account]];
  if (!prefix && objectEntry && run.startsWith("../")) {
    const file = path.resolve(agent, run);
    if (file.startsWith(account + path.sep)) return programFor("account/scripts/" + path.relative(account, file), agent, workspace, library, objectEntry);
    if (file.startsWith(path.join(workspace, "tools") + path.sep)) return programFor("workspace/" + path.relative(workspace, file), agent, workspace, library, objectEntry);
    if (!file.startsWith(shared + path.sep) && !["skills", "knowledge"].some(dir => file.startsWith(path.join(workspace, dir) + path.sep))) {
      throw new Error(`invalid script path: ${run}`);
    }
    return { file: regular(file, workspace), sharedLibrary: false, skillHelper: !file.startsWith(shared + path.sep) };
  }
  const rel = path.posix.normalize(run.slice(prefix.length));
  if (!rel || rel.split(/[\\/]/).some(part => !part || part === "." || part === "..")) throw new Error(`invalid script path: ${run}`);
  for (const dir of dirs) {
    const file = path.join(dir, rel);
    const skillHelper = prefix.endsWith("/skills/") || (dir === agent && rel.startsWith("skills/"));
    if ((dir === agent || skillHelper) && /(?:^|\/)(?:agent|SKILL|tool)\.md$/.test(rel)) throw new Error(`cannot move an identity file as a program: ${rel}`);
    if (fs.existsSync(file)) return { file: regular(file, dir), sharedLibrary: dir === account || prefix === "account/skills/", skillHelper, origin: dir === account ? rel : undefined };
  }
  // Another workspace in this account may already have moved the program.
  if (dirs.includes(account)) {
    const program = path.basename(rel);
    for (const def of toolDefinitions(library)) {
      if (!def.folder || def.run !== program) continue;
      const folder = path.dirname(def.file);
      const text = fs.readFileSync(def.file, "utf8");
      if (text.split(/^---[ \t]*\r?$/m)[1]?.split(/\r?\n/).includes(originComment(rel))) {
        return { file: regular(path.join(folder, program), folder), sharedLibrary: true, moved: true, origin: rel };
      }
    }
  }
  throw new Error(`script not found: ${run}`);
}

// Read metadata as data only. A helper can document flags in a Python
// docstring (:param name:) or JSDoc (@param {type} name).
function scopedNodeModules(sourceDir, destination) {
  for (let dir = sourceDir; dir !== path.dirname(dir); dir = path.dirname(dir)) {
    if (destination === dir || destination.startsWith(dir + path.sep)) return false;
    if (fs.existsSync(path.join(dir, "node_modules"))) return true;
  }
  return false;
}

function configuredFilePaths(sources, workspace, library) {
  const agentDirs = new Map([...sources.values()].map(source => [source.file, source.agent]));
  const files = [...agentDirs.keys()];
  for (const root of [workspace, path.dirname(library)]) {
    files.push(path.join(root, "AGENTS.md"), path.join(root, "project.md"));
  }
  const targets = new Map();
  for (const file of new Set(files)) {
    if (!fs.existsSync(file)) continue;
    const text = fs.readFileSync(file, "utf8");
    if (!text.includes("init") && !text.includes("mcpServers") && !text.includes("extensions")) continue;
    const data = readAuthoredFrontmatter(text).data;
    const cwd = agentDirs.get(file);
    if (cwd && data.mcpServers && typeof data.mcpServers === "object") {
      for (const server of Object.values(data.mcpServers)) {
        if (!server || typeof server.command !== "string" || server.url) continue;
        for (const arg of [server.command, ...(Array.isArray(server.args) ? server.args : [])]) {
          if (typeof arg === "string") targets.set(referencedFile(arg, cwd, workspace, library), file);
        }
      }
    }
    const web = frontmatterOf(text).web;
    const browse = web && typeof web === "object" && "browse" in web ? web.browse : undefined;
    for (const key of ["init", "extensions"]) {
      const value = browse?.[key];
      for (const item of Array.isArray(value) ? value : typeof value === "string" ? value.split(",") : []) {
        if (typeof item !== "string" || !item.trim()) continue;
        const rel = path.normalize(item.trim());
        const target = rel.startsWith("library/") ? path.resolve(library, rel.slice(8)) : path.resolve(workspace, rel);
        targets.set(key === "extensions" ? target + path.sep : target, file);
      }
    }
  }
  return file => {
    for (const [target, config] of targets) {
      if (target === file || (target.endsWith(path.sep) && file.startsWith(target))) return config;
    }
  };
}

function nodeModuleType(dir) {
  while (true) {
    const manifest = path.join(dir, "package.json");
    if (fs.existsSync(manifest)) return JSON.parse(fs.readFileSync(manifest, "utf8")).type;
    const parent = path.dirname(dir);
    if (parent === dir) return undefined;
    dir = parent;
  }
}

function programMetadata(code) {
  const doc = /^(?:#![^\n]*\n)?\s*(?:"""([\s\S]*?)"""|'''([\s\S]*?)'''|\/\*\*([\s\S]*?)\*\/)/.exec(code);
  const lines = (doc?.slice(1).find(Boolean) ?? "").split(/\r?\n/).map(line => line.replace(/^\s*\*?\s*/, ""));
  const args = Object.create(null);
  for (const line of lines) {
    const parameter = /^(?::param (\w+):|@param\s+(?:\{[^}]*\}\s+)?(\w+)\s*-?)\s*(.+)$/.exec(line);
    if (parameter) args[parameter[1] ?? parameter[2]] = parameter[3];
  }
  return { description: lines.find(line => line && !/^[:@]/.test(line)), args };
}

function scriptSidecar(file) {
  const stem = path.join(path.dirname(file), path.parse(file).name);
  for (const base of [file, stem]) {
    for (const ext of [".json", ".yaml", ".yml", ".md"]) {
      const sidecar = base + ext;
      if (sidecar === file || /^(?:agent|SKILL|tool)\.md$/.test(path.basename(sidecar)) || !fs.existsSync(sidecar)) continue;
      const text = fs.readFileSync(regular(sidecar, path.dirname(file)), "utf8");
      let metadata;
      if (ext === ".json") metadata = JSON.parse(text);
      else if (ext !== ".md") metadata = readAuthoredFrontmatter("---\n" + text + "\n---\n").data;
      else if (/^---\r?\n/.test(text)) metadata = readAuthoredFrontmatter(text).data;
      if (metadata && (typeof metadata.description === "string" || metadata.args)) return { metadata, sidecar: { file: sidecar, text } };
    }
  }
  return { metadata: {}, sidecar: undefined };
}

// Refer to the parser's offsets in the original YAML. A block sequence can
// end after blank lines and comments preceding the next top-level key.
function fieldRanges(header) {
  const nodes = [];
  let depth = 0;
  let start = 0;
  yaml.safeLoad(header, {
    listener(event, state) {
      if (event === "open") {
        if (depth === 1) start = state.position;
        depth++;
      } else if (--depth === 1) {
        nodes.push({ start, end: state.position, value: state.result });
      }
    },
  });
  const fields = new Map();
  for (let i = 0; i + 1 < nodes.length; i += 2) {
    const key = nodes[i];
    const value = nodes[i + 1];
    const text = header.slice(value.start, value.end);
    const lines = text.split("\n");
    while (lines.length > 1 && /^(?:#|$)/.test(lines.at(-1).trimStart())) lines.pop();
    const end = value.start + lines.join("\n").trimEnd().length;
    fields.set(key.value, { key: key.start, start: value.start, end });
  }
  return fields;
}

function rewrite(raw, data, names) {
  const fm = /^(\uFEFF?---[ \t]*\r?\n)([\s\S]*?)(^---[ \t]*\r?$)/m.exec(raw);
  if (!fm || fm.index !== 0) throw new Error("expected YAML frontmatter");
  const nl = fm[1].endsWith("\r\n") ? "\r\n" : "\n";
  const grants = typeof data.tools === "string" ? data.tools.split(",").map(name => name.trim()).filter(Boolean) : Array.isArray(data.tools) ? data.tools : data.tools ? [data.tools] : [];
  if (!Array.isArray(grants)) throw new Error("expected tools: to be a list");
  const added = [...new Set(names)].filter(name => !grants.some(g => g === name || g?.name === name));
  const header = fm[2];
  const fields = fieldRanges(header);
  const scripts = fields.get("scripts");
  if (!scripts) throw new Error("could not locate scripts: in the header");
  const tools = fields.get("tools");
  const edits = [{ from: scripts.key, to: scripts.end, text: tools ? "" : "tools: " + JSON.stringify(added) }];
  if (tools && added.length) {
    const value = header.slice(tools.start, tools.end);
    if (!Array.isArray(data.tools) || /^\s*\*/.test(value)) {
      edits.push({ from: tools.start, to: tools.end, text: " " + JSON.stringify([...grants, ...added]) });
    } else if (/^\s*(?:&[^\s]+\s+)?\[/.test(value)) {
      const close = tools.start + value.lastIndexOf("]");
      const comma = grants.length && !/,\s*$/.test(header.slice(tools.start, close).replace(/[ \t]+#[^\n]*/g, "")) ? ", " : "";
      edits.push({ from: close, to: close, text: comma + added.map(n => JSON.stringify(n)).join(", ") });
    } else {
      const indent = /^([ \t]*)-(?=\s|$)/m.exec(value)?.[1] ?? "  ";
      edits.push({ from: tools.end, to: tools.end, text: added.map(n => nl + indent + "- " + JSON.stringify(n)).join("") });
    }
  }
  let next = header;
  for (const edit of edits.sort((a,b) => b.from - a.from)) {
    next = next.slice(0, edit.from) + edit.text + next.slice(edit.to);
  }
  const result = fm[1] + next + raw.slice(fm[1].length + header.length);
  const expected = { ...data, tools: tools && !added.length ? data.tools : [...grants, ...added] };
  delete expected.scripts;
  if (!isDeepStrictEqual(readAuthoredFrontmatter(result).data, expected)) throw new Error("could not preserve the other frontmatter fields");
  return result;
}

function agentSources(workspace, reportShadowed = false) {
  const sources = new Map();
  for (const dir of ["agents", ...SUBAGENT_IMPORT_DIRS]) {
    const root = path.join(workspace, dir);
    if (!fs.existsSync(root)) continue;
    for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
      if (dir === "agents" && entry.isDirectory()) {
        const agent = path.join(root, entry.name);
        const file = path.join(agent, "agent.md");
        if (fs.existsSync(file)) sources.set(entry.name, { file, agent });
      } else if (dir !== "agents" && entry.isFile() && entry.name.endsWith(".md")) {
        const name = path.parse(entry.name).name;
        const file = path.join(root, entry.name);
        if (!sources.has(name)) sources.set(name, { file, agent: path.join(workspace, "agents", name) });
        else if (reportShadowed) console.error(`${file} is shadowed by ${sources.get(name).file}; remove any retired scripts: grant there before deploying.`);
      }
    }
  }
  return sources;
}

export function extractAgentScripts(workspace, library, dry, galleryNames = new Set()) {
  workspace = fs.realpathSync(workspace);
  library = fs.existsSync(library) ? fs.realpathSync(library) : path.resolve(library);
  const tools = new Map();
  const agentsToWrite = [];
  const sources = agentSources(workspace, true);
  let browserPaths;
  let definitions;
  let flows;
  let neighboringProjects;
  const destinations = new Map();
  for (const { file, agent } of sources.values()) {
    const raw = fs.readFileSync(regular(file, workspace), "utf8");
    if (!/^\uFEFF?---[ \t]*\r?\n/.test(raw)) continue;
    let data;
    try {
      data = readAuthoredFrontmatter(raw).data;
    } catch (err) {
      if (/scripts|<<:/.test(raw)) throw err;
      console.error(`${file}: malformed frontmatter; skipped this agent during extraction`);
      continue;
    }
    if (!Object.hasOwn(data, "scripts")) continue;
    const denials = toolDenials(frontmatterOf(raw).disallowedTools).own;
    const names = [];
    const entries = data.scripts ?? [];
    if (!Array.isArray(entries)) throw new Error(`${file}: scripts must be a list`);
    for (const entry of entries) {
      let spec = typeof entry === "string" ? { run: entry } : entry;
      if (!spec || typeof spec !== "object") throw new Error(`${file}: expected a script entry`);
      if (spec.name !== undefined) {
        if (typeof spec.name !== "string" || !spec.name) throw new Error(`${file}: invalid tool name`);
        if (!/^[a-zA-Z0-9_][\w.-]*$/.test(spec.name)) spec = { ...spec, name: spec.name.replace(/[^a-zA-Z0-9_]/g, "_") };
      }
      let source;
      if (typeof spec.run === "string" && spec.run.trim()) {
        source = programFor(spec.run, agent, workspace, library, typeof entry === "object");
      } else if (typeof spec.code === "string" && typeof spec.name === "string") {
        const ext = spec.codeExt ?? ".mjs";
        if (!/^\.[a-zA-Z0-9]+$/.test(ext)) throw new Error(`${file}: invalid inline program extension`);
        source = { file: "", sharedLibrary: false, program: spec.name + ext };
      } else throw new Error(`${file}: expected a program filename or named inline code`);
      const program = source.file ? path.basename(source.file) : source.program;
      if (source.sharedLibrary && !LIBRARY_TEXT_EXT.test(program)) {
        throw new Error(`${source.file}: unsupported library program extension; rename the program and update its grant before extracting`);
      }
      const name = spec.name ?? path.parse(program).name;
      if (program.toLowerCase() === "tool.md" || !/^[a-zA-Z0-9_][\w.-]*$/.test(name)) {
        throw new Error(`${file}: cannot preserve tool name ${spec.name ?? name} as file stem ${name}`);
      }
      const gallery = platform.galleryDir();
      if (gallery && toolDefinitions(gallery).some(def => def.name === name)) throw new Error(`tool would shadow a gallery tool: ${name}`);
      if (galleryNames.has(name)) throw new Error(`tool would shadow a gallery tool: ${name}`);
      const priorName = destinations.get(name.toLowerCase());
      if (priorName && priorName !== name) throw new Error(`tool names differ only by case: ${priorName}, ${name}`);
      destinations.set(name.toLowerCase(), name);
      if (!source.file && /(?:["'`]\.{1,2}\/|__dirname|__filename|__file__|import\.meta\.url|require_relative)/.test(spec.code)) {
        throw new Error(`${file}: inline tool ${name} uses a path relative to its original location; migrate its dependencies with the program`);
      }
      const bytes = source.file ? fs.readFileSync(source.file) : Buffer.from(spec.code);
      if (!isUtf8(bytes)) throw new Error(`${source.file || name} must be converted to UTF-8 before extraction`);
      const { metadata, sidecar } = source.file ? scriptSidecar(source.file) : { metadata: {}, sidecar: undefined };
      const doc = programMetadata(bytes.toString("utf8"));
      const description = spec.description || metadata.description || doc.description || "TODO: describe this tool";
      const ownsProgram = source.keepProgram && path.dirname(source.file) === path.join(source.sharedLibrary ? library : workspace, "tools", name);
      const manifest = { name, run: program, description };
      for (const key of ["args", "interpreter", "timeout", "outward", "test_mode", "network"]) {
        if (Object.hasOwn(spec, key)) manifest[key] = spec[key];
        else if (!spec.name && key === "args" && metadata.args) manifest.args = metadata.args;
      }
      if (spec.secrets === "proxied") manifest.secrets = "proxied";
      if (!spec.name && !manifest.args && Object.keys(doc.args).length) manifest.args = doc.args;
      const guide = typeof spec.guide === "string" ? spec.guide : "";
      const content = "---\n" + (source.origin ? originComment(source.origin) + "\n" : "") + Object.entries(manifest).map(([k,v]) => k + ": " + JSON.stringify(v)).join("\n") + "\n---\n" + (guide ? "\n" + guide + "\n" : "");
      const sharedFolder = path.join(library, "tools", name);
      const sharedManifest = path.join(sharedFolder, "tool.md");
      const localOverride = (source.keepProgram && source.sharedLibrary && !source.file.startsWith(sharedFolder + path.sep)) || source.moved && source.file === path.join(sharedFolder, program) && fs.readFileSync(regular(sharedManifest, sharedFolder), "utf8") !== content;
      const folder = path.join(source.sharedLibrary && !localOverride ? library : workspace, "tools", name);
      if (!source.file && program.endsWith(".js") && nodeModuleType(path.join(agent, ".tool-code")) !== nodeModuleType(folder)) {
        throw new Error(`inline program ${name} changes Node module type when moved into ${folder}; migrate it by hand`);
      }
      if (!source.file && /\.(?:[cm]?js|ts)$/.test(program) && scopedNodeModules(path.join(agent, ".tool-code"), folder)) {
        throw new Error(`${name} uses the original agent's Node module search path; migrate its dependencies with the inline program`);
      }
      const keepSidecar = Boolean(sidecar && path.dirname(sidecar.file) === agent);
      const removedPaths = [source.file, keepSidecar ? undefined : sidecar?.file].filter(Boolean);
      definitions ??= [...toolDefinitions(workspace), ...toolDefinitions(library)];
      for (const def of definitions) {
        if (def.name === name && def.file !== path.join(folder, "tool.md") && !(localOverride && def.file === sharedManifest)) throw new Error(`tool would shadow an existing definition: ${def.file}`);
        if (!source.file || source.moved || source.skillHelper || source.keepProgram) continue;
        if (def.programs.some(arg => removedPaths.includes(referencedFile(arg, def.folder && !def.mcp ? path.dirname(def.file) : agent, workspace, library)))) {
          throw new Error(`${def.file} also references the program or its metadata; migrate that tool before extracting ${name}`);
        }
      }
      if (source.origin && !source.moved) {
        const root = path.dirname(library);
        const workspaces = accountWorkspacesDir(root);
        neighboringProjects ??= workspaces ? listWorkspaceDirs(root).map(n => path.join(workspaces, n)).filter(dir => dir !== workspace) : [];
        for (const dir of neighboringProjects) {
          const browser = configuredFilePaths(agentSources(dir), dir, library);
          const config = removedPaths.map(browser).find(Boolean);
          if (config) throw new Error(`${config} references a file needed by its browser or MCP configuration; update the path before extracting ${name}`);
          const uses = toolDefinitions(dir).find(def => def.programs.some(arg =>
            removedPaths.includes(referencedFile(arg, def.folder && !def.mcp ? path.dirname(def.file) : path.join(dir, "agents", "agent"), dir, library))))
            ?? removedPaths.map(file => flowUsing(flowSources(dir), file, dir, library)).find(Boolean);
          if (uses) throw new Error(`${uses.file} also uses ${source.file}; update it before extraction`);
        }
      }
      if (source.file && !source.moved && !ownsProgram) {
        const parent = path.dirname(source.file);
        if (!source.keepProgram && !source.skillHelper) {
          browserPaths ??= configuredFilePaths(sources, workspace, library);
          const config = removedPaths.map(browserPaths).find(Boolean);
          if (config) throw new Error(`${config} uses ${source.file} in its browser or MCP configuration; update its path before extracting ${name}`);
        }
        if (/\.(?:[cm]?js|ts)$/.test(program) && scopedNodeModules(parent, folder)) {
          throw new Error(`${source.file} has a private node_modules search path; migrate its dependencies together`);
        }
        if (program.endsWith(".js") && nodeModuleType(parent) !== nodeModuleType(folder)) {
          throw new Error(`${source.file} changes Node module type in ${folder}; move its package.json with the program`);
        }
        const code = bytes.toString("utf8");
        if (/(?:^|[^.])\.\.\//m.test(code)) throw new Error(`${source.file} uses a parent-relative path; migrate its dependencies with the program`);
        if (sidecar && !keepSidecar && code.includes("/" + path.basename(sidecar.file))) {
          throw new Error(`${source.file} reads its original sidecar; update the path before extracting ${name}`);
        }
        const sibling = fs.readdirSync(parent).find(entry => entry !== program && path.join(parent, entry) !== sidecar?.file &&
          (code.includes(entry) || [...code.matchAll(/(?:^|\n)\s*(?:from|import)\s+([\w.]+)/g)].some(m => m[1].split(".").includes(path.parse(entry).name)) || /(?:__dirname|__file__|import\.meta\.url|require_relative|from \.|import\s*\(|require\s*\(\s*[^'"])/.test(code)));
        if (sibling) throw new Error(`${source.file} may depend on ${sibling}; move the program and its dependencies into a folder tool together`);
        if (!source.skillHelper && !source.keepProgram) {
          flows ??= flowSources(workspace);
          const referenced = removedPaths.map(file => flowUsing(flows, file, workspace, library)).find(Boolean);
          if (referenced) throw new Error(`${referenced.file} references ${program}; update its path before extracting ${name}`);
        }
      }
      const localTool = path.join(workspace, "tools", name);
      if (source.sharedLibrary && !localOverride && (fs.existsSync(localTool) || fs.existsSync(localTool + ".md"))) {
        throw new Error(`project tool would shadow library tool: ${name}`);
      }
      if (fs.existsSync(path.dirname(folder)) && fs.realpathSync(path.dirname(folder)) !== path.dirname(folder)) throw new Error("tools/ is a link");
      const sidecarName = sidecar && (path.basename(sidecar.file).toLowerCase() === "tool.md" ? program + ".md" : path.basename(sidecar.file));
      const existing = fs.lstatSync(folder, { throwIfNoEntry: false });
      const addManifest = ownsProgram && existing?.isDirectory() && !fs.lstatSync(path.join(folder, "tool.md"), { throwIfNoEntry: false });
      let reuse = false;
      if (source.keepProgram && existing?.isDirectory() && !addManifest) {
        const parsed = readAuthoredFrontmatter(fs.readFileSync(regular(path.join(folder, "tool.md"), folder), "utf8"));
        const { name: declared = name, run, description: _description, ...config } = parsed.data;
        const { name: _name, run: _run, description: _doc, ...wanted } = manifest;
        const target = typeof run === "string" ? scopedPath(run) : undefined;
        const existingTarget = target === undefined ? undefined : target.startsWith("workspace/tools/") ? path.resolve(workspace, target.slice(10)) :
          target.startsWith("account/tools/") ? path.resolve(library, target.slice(8)) : path.resolve(folder, target);
        reuse = declared === name && existingTarget === source.file && isDeepStrictEqual(config, wanted) &&
          (!spec.description || spec.description === _description) && (!guide || guide.trim() === parsed.content.trim());
      }
      if (fs.existsSync(folder + ".md") || existing && !reuse && !addManifest && (
        !existing.isDirectory() ||
        fs.readFileSync(regular(path.join(folder, "tool.md"), folder), "utf8") !== content ||
        !fs.readFileSync(regular(path.join(folder, program), folder)).equals(bytes) ||
        sidecar && sidecarName && fs.readFileSync(regular(path.join(folder, sidecarName), folder), "utf8") !== sidecar.text
      )) throw new Error(`tool already exists: ${name}`);
      const previous = tools.get(name);
      if (previous && (previous.file !== source.file || previous.content !== content || !previous.bytes.equals(bytes))) throw new Error(`conflicting grants for ${name}`);
      tools.set(name, { ...source, sharedLibrary: source.sharedLibrary && !localOverride, content, folder, program, sidecar, sidecarName, keepSidecar, existing, addManifest, bytes });
      if (denials.has(entry?.name) || denials.has(name) || denials.has(name.replace(/[^a-zA-Z0-9_]/g, "_"))) continue;
      names.push(isRuntimeTool(name) || PROVIDER_SDK_TOOLS.has(name) ? `[[${name}]]` : name);
    }
    agentsToWrite.push({ file, raw, next: rewrite(raw, data, names) });
  }
  for (const source of tools.values()) {
    if (!source.file || source.keepProgram || source.skillHelper || source.moved) continue;
    for (const caller of tools.values()) {
      if (caller.file !== source.file && caller.bytes.toString("utf8").includes("/" + source.program)) {
        throw new Error(`${caller.program} references ${source.program}; migrate the programs together`);
      }
    }
  }
  if (!dry) {
    for (const { file, raw } of agentsToWrite) if (fs.readFileSync(file, "utf8") !== raw) throw new Error(`changed during extract: ${file}`);
    for (const tool of tools.values()) {
      if (tool.addManifest) fs.writeFileSync(path.join(tool.folder, "tool.md"), tool.content, { flag: "wx" });
      if (tool.existing) continue;
      fs.mkdirSync(path.dirname(tool.folder), { recursive: true });
      const staging = fs.mkdtempSync(path.join(path.dirname(tool.folder), ".extract-"));
      try {
        fs.writeFileSync(path.join(staging, tool.program), tool.bytes, { mode: tool.file ? fs.statSync(tool.file).mode : 0o755 });
        if (tool.sidecar) fs.writeFileSync(path.join(staging, tool.sidecarName), tool.sidecar.text, { flag: "wx", mode: fs.statSync(tool.sidecar.file).mode & 0o777 });
        fs.writeFileSync(path.join(staging, "tool.md"), tool.content);
        fs.chmodSync(staging, 0o777 & ~process.umask());
        fs.renameSync(staging, tool.folder);
      } finally {
        fs.rmSync(staging, { recursive: true, force: true });
      }
    }
    // The replacement tools are staged. Leave grants on the originals if the
    // program or its metadata changed while staging.
    for (const tool of tools.values()) {
      if (tool.file && !fs.readFileSync(tool.file).equals(tool.bytes)) throw new Error(`changed during extract: ${tool.file}`);
      if (tool.sidecar && fs.readFileSync(tool.sidecar.file, "utf8") !== tool.sidecar.text) throw new Error(`changed during extract: ${tool.sidecar.file}`);
    }
    for (const { file, raw, next } of agentsToWrite) {
      const temp = file + ".extract-" + randomUUID();
      try {
        fs.writeFileSync(temp, next, { flag: "wx", mode: fs.statSync(file).mode });
        if (fs.readFileSync(file, "utf8") !== raw) throw new Error(`changed during extract: ${file}`);
        fs.renameSync(temp, file);
      } finally {
        fs.rmSync(temp, { force: true });
      }
    }
    const removed = new Set();
    for (const tool of tools.values()) {
      if (!tool.file || tool.moved || tool.skillHelper || tool.keepProgram || removed.has(tool.file)) continue;
      removed.add(tool.file);
      if (!fs.readFileSync(tool.file).equals(tool.bytes)) throw new Error(`changed during extract: ${tool.file}`);
      fs.unlinkSync(tool.file);
      if (tool.sidecar && !tool.keepSidecar && !removed.has(tool.sidecar.file)) {
        removed.add(tool.sidecar.file);
        if (fs.readFileSync(tool.sidecar.file, "utf8") !== tool.sidecar.text) throw new Error(`changed during extract: ${tool.sidecar.file}`);
        fs.unlinkSync(tool.sidecar.file);
      }
    }
  }
  return [...tools].map(([name, t]) => [name, t.program, t.sharedLibrary ? "library/" : ""]);
}
