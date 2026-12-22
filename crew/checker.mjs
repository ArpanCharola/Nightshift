// Checker: local gates for one converted file. Every gate must run AND pass; a gate that cannot run is a failure.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { config, ROOT } from "./config.mjs";
import { showHead } from "./git.mjs";
import { countByRule, describeRegressions, regressions } from "./judge.mjs";
import { run } from "./proc.mjs";

const node = process.execPath;
const tail = (s, n = 3500) => (s.length > n ? `...${s.slice(-n)}` : s);

export async function runTsc() {
  const tsc = join(config.target, "node_modules", "typescript", "bin", "tsc");
  if (!existsSync(tsc)) return { name: "tsc", ok: false, ran: false, detail: "typescript is not installed in target/" };
  const r = await run(node, [tsc, "--noEmit", "-p", "tsconfig.json"], { cwd: config.target, timeoutMs: 10 * 60_000 });
  return { name: "tsc", ok: r.code === 0 && !r.timedOut, ran: true, detail: tail(r.stdout + r.stderr) };
}

export async function runTests() {
  const mocha = join(config.target, "node_modules", "mocha", "bin", "mocha");
  if (!existsSync(mocha)) return { name: "tests", ok: false, ran: false, detail: "mocha is not installed in target/" };
  // Tests load the built bundle (index.js, validator.js), so rebuild from the converted sources first.
  const babel = join(config.target, "node_modules", "@babel", "cli", "bin", "babel.js");
  for (const args of [[babel, "src", "-d", ".", "--extensions", ".js,.ts"], [join(config.target, "build-browser.mjs")]]) {
    const b = await run(node, args, { cwd: config.target, timeoutMs: 10 * 60_000 });
    if (b.code !== 0) return { name: "tests", ok: false, ran: true, detail: `build failed:\n${tail(b.stdout + b.stderr)}` };
  }
  const r = await run(node, [mocha, "--require", "./test-setup.cjs", "--extension", "js,ts", "--recursive", "--reporter", "dot"], {
    cwd: config.target,
    timeoutMs: 15 * 60_000
  });
  const out = r.stdout + r.stderr;
  const passing = Number(/(\d+) passing/.exec(out)?.[1] ?? 0);
  const failing = Number(/(\d+) failing/.exec(out)?.[1] ?? 0);
  const ok = r.code === 0 && failing === 0 && passing === config.expectedTests;
  return { name: "tests", ok, ran: true, passing, failing, detail: ok ? `${passing} passing` : tail(out) };
}

const ESLINT = join(ROOT, "node_modules", "eslint", "bin", "eslint.js");
const ESLINT_CONFIG = join(ROOT, "crew", "eslint.sonar.config.mjs");

/** eslint-plugin-sonarjs messages for a file on disk, or for stdin text pretending to live at `path`. */
async function lintMessages(path, stdinText) {
  const args = [ESLINT, "-c", ESLINT_CONFIG, "-f", "json"];
  if (stdinText !== undefined) args.push("--stdin", "--stdin-filename", path);
  else args.push(path);
  const r = await run(node, args, { cwd: ROOT, timeoutMs: 5 * 60_000, input: stdinText });
  try {
    return { ran: true, messages: JSON.parse(r.stdout).flatMap((x) => x.messages) };
  } catch {
    return { ran: false, detail: tail(r.stdout + r.stderr) };
  }
}

/**
 * SonarJS lint, judged against the original: only rules whose count went up versus `baselinePath` on HEAD fail.
 * A file with no original on HEAD has an empty baseline.
 */
export async function runSonarLint(file, baselinePath = file) {
  if (!existsSync(ESLINT)) return { name: "sonarjs", ok: false, ran: false, detail: "root eslint is not installed" };
  const after = await lintMessages(join(config.target, file));
  if (!after.ran) return { name: "sonarjs", ok: false, ran: false, detail: after.detail };
  const original = await showHead(`target/${baselinePath}`);
  let before = { ran: true, messages: [] };
  if (original !== undefined) before = await lintMessages(join(config.target, baselinePath), original);
  if (!before.ran) return { name: "sonarjs", ok: false, ran: false, detail: `baseline lint failed: ${before.detail}` };
  const added = regressions(countByRule(before.messages), countByRule(after.messages));
  const lines = after.messages.filter((m) => added.some((a) => a.rule === (m.ruleId ?? "parse"))).map((m) => `${file}:${m.line}:${m.column} ${m.ruleId ?? "parse"} ${m.message}`);
  return {
    name: "sonarjs",
    ok: added.length === 0,
    ran: true,
    detail: added.length ? `new sonarjs issues versus the original (${describeRegressions(added)}):\n${lines.join("\n")}` : `no new issues (${before.messages.length} inherited, ${after.messages.length} now)`
  };
}

export async function checkFile(tsFile, { baselinePath = tsFile } = {}) {
  const gates = [await runTsc(), await runTests(), await runSonarLint(tsFile, baselinePath)];
  const failed = gates.filter((g) => !g.ok);
  return {
    ok: failed.length === 0,
    gates: gates.map(({ name, ok, ran }) => ({ name, ok, ran })),
    report: failed.map((g) => `## ${g.name}${g.ran ? "" : " (could not run)"}\n${g.detail}`).join("\n\n")
  };
}
