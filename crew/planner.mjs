// Planner: orders the JavaScript files so that a file comes after everything it imports (leaf files first).
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { config } from "./config.mjs";

const EXT = [".js", ".ts"];
const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));

const IMPORT_RE = /(?:from\s+|import\s+|require\()\s*['"](\.{1,2}\/[^'"]+)['"]/g;

export function resolveImport(fromFile, spec, known) {
  const base = resolve(dirname(fromFile), spec);
  for (const c of [base, ...EXT.map((e) => base + e), ...EXT.map((e) => join(base, `index${e}`))]) {
    if (known.has(c)) return c;
  }
  return undefined;
}

/** Pure ordering: files = absolute paths; read = (path) => source text. */
export function orderFiles(files, read) {
  const known = new Set(files);
  const deps = new Map(files.map((f) => [f, new Set()]));
  for (const f of files) {
    for (const m of read(f).matchAll(IMPORT_RE)) {
      const dep = resolveImport(f, m[1], known);
      if (dep && dep !== f) deps.get(f).add(dep);
    }
  }
  const done = new Set();
  const order = [];
  const remaining = new Set([...files].sort());
  while (remaining.size) {
    const ready = [...remaining].filter((f) => [...deps.get(f)].every((d) => done.has(d)));
    // A cycle leaves nothing ready: take the file with the fewest unfinished imports.
    const pick = ready.length
      ? ready
      : [[...remaining].sort((a, b) => unfinished(a) - unfinished(b))[0]];
    for (const f of pick) { order.push(f); done.add(f); remaining.delete(f); }
  }
  return { order, deps };

  function unfinished(f) {
    return [...deps.get(f)].filter((d) => !done.has(d)).length;
  }
}

export function planFiles() {
  const srcDir = join(config.target, "src");
  const files = walk(srcDir).filter((f) => f.endsWith(".js"));
  const { order, deps } = orderFiles(files, (f) => readFileSync(f, "utf8"));
  const rel = (f) => relative(config.target, f).replaceAll("\\", "/");
  return order.map((f) => ({ file: rel(f), imports: [...deps.get(f)].map(rel) }));
}

/** The plan is written once and reused after a restart, so the workflow graph never changes shape. */
export function loadOrCreatePlan() {
  const path = join(config.stateDir, "plan.json");
  if (existsSync(path)) return JSON.parse(readFileSync(path, "utf8"));
  mkdirSync(config.stateDir, { recursive: true });
  const plan = { createdAt: new Date().toISOString(), files: planFiles() };
  writeFileSync(`${path}.tmp`, JSON.stringify(plan, null, 2));
  renameSync(`${path}.tmp`, path);
  return plan;
}
