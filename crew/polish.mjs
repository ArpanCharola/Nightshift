// Polish: after every file is converted, keep fixing open SonarCloud issues until the time budget is spent.
// When no issue is left, a "type review" pass tightens the types of each converted file once.
// Source fixes are committed alone; a failed fix is reverted; state/logs go in their own commit.
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { checkFile } from "./checker.mjs";
import { config } from "./config.mjs";
import { convert } from "./converter.mjs";
import { commitPaths, commitState, git, push, revertCommits } from "./git.mjs";
import { countByRule } from "./judge.mjs";
import { pastDeadline } from "./migrate.mjs";
import { log } from "./log.mjs";
import { describeIssues, openTsIssues, verifyCommit } from "./sonar.mjs";

const reviewFile = () => join(config.stateDir, "polish.json");

/** Files the type review already handled (marked before the work starts, so a kill never repeats one). */
export function loadReviewed() {
  try { return JSON.parse(readFileSync(reviewFile(), "utf8")).reviewed ?? []; } catch { return []; }
}

export function saveReviewed(reviewed) {
  mkdirSync(config.stateDir, { recursive: true });
  writeFileSync(`${reviewFile()}.tmp`, JSON.stringify({ reviewed }, null, 2));
  renameSync(`${reviewFile()}.tmp`, reviewFile());
}

/** Converted source files as repo paths: target/src/**\/*.ts, declaration files excluded. */
export function listTsFiles() {
  const src = join(config.target, "src");
  if (!existsSync(src)) return [];
  return readdirSync(src, { recursive: true })
    .map((p) => String(p).replace(/\\/g, "/"))
    .filter((p) => p.endsWith(".ts") && !p.endsWith(".d.ts"))
    .sort()
    .map((p) => `target/src/${p}`);
}

const baseName = (path) => path.split("/").pop().replace(/\.ts$/, "");

export async function polish(deps = {}) {
  const d = { openTsIssues, convert, checkFile, commitPaths, commitState, git, push, verifyCommit, revertCommits, pastDeadline, log, listTsFiles, loadReviewed, saveReviewed, ...deps };
  const results = [];
  const tried = new Map();
  while (!d.pastDeadline()) {
    let issues;
    try {
      issues = await d.openTsIssues();
    } catch (e) {
      d.log("polish.cannot-read-issues", { error: e.message });
      break;
    }
    const byFile = Map.groupBy(issues, (i) => i.file);
    const next = [...byFile.entries()].find(([f]) => (tried.get(f) ?? 0) < 2);
    if (!next) {
      d.log("polish.nothing-left", { open: issues.length });
      if (!issues.length) await typeReview(d, results);
      break;
    }
    const [path, list] = next;
    tried.set(path, (tried.get(path) ?? 0) + 1);
    const ts = path.replace(/^target\//, "");
    try {
      d.log("polish.start", { path, issues: list.length });
      const failure = describeIssues(list);
      const prompt = `Fix the problems below in ${ts} only. Keep behaviour identical, keep strict typing (no any, no @ts-ignore). Edit only ${ts}. Do not ask questions.\n\n${failure}`;
      const r = await d.convert(ts, { failure, lessons: [], promptOverride: prompt });
      if (!r.ok) { await d.git(["checkout", "HEAD", "--", path], { allowFail: true }); continue; }
      const check = await d.checkFile(ts, { baselinePath: ts });
      if (!check.ok) { d.log("polish.local-check-failed", { path }); await d.git(["checkout", "HEAD", "--", path], { allowFail: true }); continue; }
      const sha = await d.commitPaths([path], `Fix ${baseName(path)} Sonar issues`);
      if (!sha) continue;
      await d.push();
      const v = await d.verifyCommit(sha, path, countByRule(list, (i) => i.rule));
      results.push({ path, ok: v.ok });
      if (!v.ok) {
        d.log("polish.sonar-worse", { path, regressions: v.regressions, error: v.error });
        await d.revertCommits([sha], `Revert ${baseName(path)} Sonar fix`);
        await d.push();
      }
      const st = await d.commitState("Save polish crew progress");
      if (st) await d.push();
    } catch (e) {
      d.log("polish.exception", { path, error: String(e?.stack ?? e).slice(0, 600) });
      await d.git(["checkout", "HEAD", "--", path], { allowFail: true });
    }
  }
  return { fixed: results.filter((r) => r.ok).length, attempted: results.length };
}

/** Phase 2: tighten the types of each converted file once, gated exactly like a polish fix. */
async function typeReview(d, results) {
  const reviewed = new Set(d.loadReviewed());
  for (const path of d.listTsFiles()) {
    if (d.pastDeadline()) break;
    if (reviewed.has(path)) continue;
    reviewed.add(path);
    d.saveReviewed([...reviewed]);
    const ts = path.replace(/^target\//, "");
    try {
      d.log("type-review.start", { path });
      const prompt = `Review the types in ${ts} only and tighten them: explicit exported signatures, precise unions and interfaces, no any, no @ts-ignore. Keep behaviour identical. Edit only ${ts}. If the types are already good, change nothing. Do not ask questions.`;
      const r = await d.convert(ts, { failure: undefined, lessons: [], promptOverride: prompt });
      if (!r.ok) { d.log("type-review.result", { path, outcome: "convert-failed" }); await d.git(["checkout", "HEAD", "--", path], { allowFail: true }); continue; }
      const check = await d.checkFile(ts, { baselinePath: ts });
      if (!check.ok) { d.log("type-review.result", { path, outcome: "local-check-failed" }); await d.git(["checkout", "HEAD", "--", path], { allowFail: true }); continue; }
      const sha = await d.commitPaths([path], `Tighten types in ${baseName(path)}`);
      if (!sha) { d.log("type-review.result", { path, outcome: "unchanged" }); continue; }
      await d.push();
      const v = await d.verifyCommit(sha, path, {}); // no open issues on the file: any new one is a regression
      results.push({ path, ok: v.ok });
      d.log("type-review.result", { path, outcome: v.ok ? "committed" : "sonar-worse", sha, regressions: v.regressions, error: v.error });
      if (!v.ok) {
        await d.revertCommits([sha], `Revert ${baseName(path)} type review`);
        await d.push();
      }
      const st = await d.commitState("Save polish crew progress");
      if (st) await d.push();
    } catch (e) {
      d.log("type-review.result", { path, outcome: "exception", error: String(e?.stack ?? e).slice(0, 600) });
      await d.git(["checkout", "HEAD", "--", path], { allowFail: true });
    }
  }
}
