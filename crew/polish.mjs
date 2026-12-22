// Polish: after every file is converted, keep fixing open SonarCloud issues until the time budget is spent.
// Source fixes are committed alone; a failed fix is reverted; state/logs go in their own commit.
import { checkFile } from "./checker.mjs";
import { convert } from "./converter.mjs";
import { commitPaths, commitState, git, push, revertCommits } from "./git.mjs";
import { countByRule } from "./judge.mjs";
import { pastDeadline } from "./migrate.mjs";
import { log } from "./log.mjs";
import { describeIssues, openTsIssues, verifyCommit } from "./sonar.mjs";

export async function polish() {
  const results = [];
  const tried = new Map();
  while (!pastDeadline()) {
    let issues;
    try {
      issues = await openTsIssues();
    } catch (e) {
      log("polish.cannot-read-issues", { error: e.message });
      break;
    }
    const byFile = Map.groupBy(issues, (i) => i.file);
    const next = [...byFile.entries()].find(([f]) => (tried.get(f) ?? 0) < 2);
    if (!next) { log("polish.nothing-left", { open: issues.length }); break; }
    const [path, list] = next;
    tried.set(path, (tried.get(path) ?? 0) + 1);
    const ts = path.replace(/^target\//, "");
    try {
      log("polish.start", { path, issues: list.length });
      const failure = describeIssues(list);
      const prompt = `Fix the problems below in ${ts} only. Keep behaviour identical, keep strict typing (no any, no @ts-ignore). Edit only ${ts}. Do not ask questions.\n\n${failure}`;
      const r = await convert(ts, { failure, lessons: [], promptOverride: prompt });
      if (!r.ok) { await git(["checkout", "HEAD", "--", path], { allowFail: true }); continue; }
      const check = await checkFile(ts, { baselinePath: ts });
      if (!check.ok) { log("polish.local-check-failed", { path }); await git(["checkout", "HEAD", "--", path], { allowFail: true }); continue; }
      const sha = await commitPaths([path], `Fix ${path.split("/").pop().replace(/\.ts$/, "")} Sonar issues`);
      if (!sha) continue;
      await push();
      const v = await verifyCommit(sha, path, countByRule(list, (i) => i.rule));
      results.push({ path, ok: v.ok });
      if (!v.ok) {
        log("polish.sonar-worse", { path, regressions: v.regressions, error: v.error });
        await revertCommits([sha], `Revert ${path.split("/").pop().replace(/\.ts$/, "")} Sonar fix`);
        await push();
      }
      const st = await commitState("Save polish crew progress");
      if (st) await push();
    } catch (e) {
      log("polish.exception", { path, error: String(e?.stack ?? e).slice(0, 600) });
      await git(["checkout", "HEAD", "--", path], { allowFail: true });
    }
  }
  return { fixed: results.filter((r) => r.ok).length, attempted: results.length };
}
