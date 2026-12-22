// The per-file crew. Four separate Omega workflow nodes, each a handoff saved to state/files/<file>.json:
//   Converter (one attempt) -> Checker (tsc, tests, sonarjs vs the original) -> Lander (commit, push, SonarCloud)
//   -> Reporter (result line, separate state/logs commit).
// Every step is idempotent: a restart re-enters the node that was running and picks up from the saved state.
import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { config } from "./config.mjs";
import { checkFile } from "./checker.mjs";
import { convert, stopCrew } from "./converter.mjs";
import { changedPaths, commitConversion, commitState, git, head, headState, push, restoreFile, revertCommits, tsName } from "./git.mjs";
import { loadFileState, saveFileState, isTerminal } from "./filestate.mjs";
import { describeRegressions } from "./judge.mjs";
import { log } from "./log.mjs";
import { recallLessons, recordLesson } from "./memory.mjs";
import { baselineCounts, describeIssues, verifyCommit } from "./sonar.mjs";

export const deadline = () => Number(process.env.NIGHTSHIFT_DEADLINE_MS || 0) || undefined;
export const pastDeadline = () => deadline() !== undefined && Date.now() > deadline();

const baseName = (f) => f.replace(/^.*\//, "").replace(/\.\w+$/, "");
const noop = (s, why) => ({ file: s.file, status: s.status, noop: why });

/** Converter may edit only the file and its .ts twin. Anything else it touched is undone. */
export async function enforceScope(file) {
  const allowed = [`target/${file}`, `target/${tsName(file)}`];
  const violations = [];
  for (const p of await changedPaths()) {
    if (allowed.includes(p) || p.startsWith("runs/") || p.startsWith("state/")) continue;
    violations.push(p);
    const r = await git(["checkout", "HEAD", "--", p], { allowFail: true });
    if (r.code !== 0) rmSync(join(config.root, p), { force: true, recursive: true });
  }
  if (violations.length) log("converter.scope-violation", { file, violations });
  return violations;
}

/** Why the crew must stop after this converter result, or undefined when it can go on. */
export function haltReason(conv) {
  if (conv.spawnError) return `the converter (Tirion) could not be started: ${conv.spawnError}`;
  if (conv.tripped) return `circuit breaker: ${conv.trippedReason}; last output: ${String(conv.output ?? "").slice(-300)}`;
  return undefined;
}

/** The real collaborators; tests pass fakes. */
export const realDeps = {
  convert, stop: stopCrew, check: checkFile, enforceScope, recallLessons, recordLesson, baselineCounts, verifyCommit,
  restore: restoreFile, headState, commit: commitConversion, push, revertCommits, head,
  readsTs: async (file) => existsSync(join(config.target, tsName(file))),
  readsJs: async (file) => existsSync(join(config.target, file))
};

/** Final verdict for a file: restore the tree, remember why, save. */
export async function reject(file, reason, d = realDeps) {
  const s = loadFileState(file);
  s.status = "rejected";
  s.reason = String(reason).slice(0, 1500);
  saveFileState(s);
  try {
    if (!(await d.headState(file)).converted) await d.restore(file);
  } catch (e) {
    log("restore.failed", { file, error: e.message });
  }
  await d.recordLesson(file, `REJECTED: ${s.reason}`.slice(0, 900)).catch(() => {});
  log("file.rejected", { file, reason: s.reason });
  return { file, status: "rejected", reason: s.reason };
}

/** One file's exception marks it rejected and the run goes on. */
export async function guard(file, label, fn, d = realDeps) {
  try {
    return await fn();
  } catch (e) {
    log(`${label}.exception`, { file, error: String(e?.stack ?? e).slice(0, 800) });
    return reject(file, `${label} threw: ${e?.message ?? e}`, d).catch((e2) => ({ file, status: "rejected", reason: String(e2) }));
  }
}

// ---- Converter --------------------------------------------------------------------------------

export async function convertStep(file, n, d = realDeps) {
  const ts = tsName(file);
  let s = loadFileState(file);
  if (isTerminal(s) || s.passed) return noop(s, "done");
  if (s.attempt >= n) return noop(s, "attempt already done");
  if (pastDeadline()) return reject(file, "time budget used up", d);

  const hs = await d.headState(file);
  if (hs.converted) {
    // Landed by an earlier run (accepted and pushed): never redone.
    s.status = "skipped";
    s.reason = "already converted on HEAD";
    saveFileState(s);
    return noop(s, "already converted");
  }
  if (s.sonarBaseline === undefined) {
    s.sonarBaseline = await d.baselineCounts(`target/${file}`);
    if (s.sonarBaseline === undefined) return reject(file, "SonarCloud baseline for the original file could not be read, so the check cannot run", d);
    saveFileState(s);
  }
  // A .ts that is not on HEAD is never trusted: whatever a killed run left behind is restored and redone.
  await d.restore(file);
  const lessons = await d.recallLessons(file);
  const conv = await d.convert(file, { failure: s.failure, lessons });
  // The converter could not run at all, or keeps failing instantly: stop the crew. The file is not rejected, no attempt is
  // recorded and nothing is committed; a restart redoes it.
  const halt = haltReason(conv);
  if (halt) return d.stop(halt);
  if (conv.aborted) return reject(file, "time budget used up while waiting for the provider", d);
  const violations = await d.enforceScope(file);
  s = loadFileState(file);
  s.attempt = n;
  s.converted = false;
  if (violations.length) s.failure = `You edited files outside the allowed two. Reverted: ${violations.join(", ")}. Touch only ${file} and ${ts}.`;
  else if (!conv.ok) s.failure = `The converter run failed or timed out:\n${conv.output}`;
  else if (!(await d.readsTs(file))) s.failure = `${ts} was not created.`;
  else if (await d.readsJs(file)) s.failure = `${file} still exists; delete it after creating ${ts}.`;
  else { s.failure = undefined; s.converted = true; }
  saveFileState(s);
  log("converter.handoff", { file, attempt: n, converted: s.converted });
  return { file, attempt: n, converted: s.converted };
}

// ---- Checker ----------------------------------------------------------------------------------

export async function checkStep(file, n, d = realDeps) {
  let s = loadFileState(file);
  if (isTerminal(s) || s.passed) return noop(s, "done");
  if (s.attempt < n || s.checkedAttempt >= n) return noop(s, "nothing to check");
  if (s.converted) {
    const check = await d.check(tsName(file), { baselinePath: file });
    log("check", { file, attempt: n, ok: check.ok, gates: check.gates });
    s = loadFileState(file);
    s.checkedAttempt = n;
    if (check.ok) { s.passed = true; s.failure = undefined; } else s.failure = check.report;
  } else {
    s.checkedAttempt = n; // the Converter already produced the failure text
  }
  saveFileState(s);
  if (!s.passed) {
    await d.recordLesson(file, `attempt ${n} failed: ${String(s.failure).slice(0, 700)}`);
    if (n >= config.maxAttempts) return reject(file, s.failure, d);
    await d.restore(file);
  }
  log("checker.handoff", { file, attempt: n, passed: s.passed });
  return { file, attempt: n, passed: s.passed };
}

// ---- Lander -----------------------------------------------------------------------------------

/** Commit, push, wait for SonarCloud, judge against the original. Resumable at every stage. */
export async function landStep(file, d = realDeps) {
  const ts = tsName(file);
  const name = baseName(file);
  const tsPath = `target/${ts}`;
  let s = loadFileState(file);
  if (isTerminal(s)) return noop(s, "done");
  if (!s.passed) return noop(s, "not accepted by the Checker");

  if (s.stage === "none" || s.stage === "committing") {
    const hs = await d.headState(file);
    if (s.stage === "committing" && hs.converted) {
      s.sha = await d.head(); // killed between commit and save: the commit is on HEAD
    } else {
      s.stage = "committing";
      saveFileState(s);
      s.sha = await d.commit(file, `Convert ${name} to TypeScript`);
      if (!s.sha) return reject(file, "nothing to commit", d);
    }
    s.stage = "committed";
    saveFileState(s);
  }
  if (s.stage === "committed") {
    try {
      await retryPush(d);
    } catch (e) {
      await d.revertCommits([s.sha], `Revert ${name} TypeScript conversion`).catch((e2) => log("git.revert.failed", { error: e2.message }));
      return reject(file, `git push failed: ${e.message}`, d);
    }
    s.stage = "pushed";
    saveFileState(s);
  }
  // stage === "pushed": killed or not, the verdict for this commit is still owed.
  let sonar = await d.verifyCommit(s.fixSha ?? s.sha, tsPath, s.sonarBaseline);
  if (!sonar.ok && sonar.ran && !s.fixSha) {
    const fixSha = await sonarFixRound(file, s, sonar, d);
    if (fixSha) {
      s.fixSha = fixSha;
      saveFileState(s);
      sonar = await d.verifyCommit(fixSha, tsPath, s.sonarBaseline);
    }
  }
  if (!sonar.ok) {
    const shas = [s.fixSha, s.sha].filter(Boolean); // newest first; source commits only
    try {
      await d.revertCommits(shas, `Revert ${name} TypeScript conversion`);
      await d.push().catch((e) => log("git.push.failed", { error: e.message }));
    } catch (e) {
      log("git.revert.failed", { file, error: e.message });
    }
    s = loadFileState(file);
    s.stage = "reverted";
    saveFileState(s);
    const why = sonar.ran
      ? `SonarCloud: the conversion added issues versus the .js (${describeRegressions(sonar.regressions)}); ${sonar.gateNote ?? "gate OK"}; ${describeIssues(sonar.issues).slice(0, 500)}`
      : `SonarCloud check could not run: ${sonar.error}`;
    return reject(file, why, d);
  }
  s = loadFileState(file);
  s.stage = "verified";
  s.status = "accepted";
  s.gateNote = sonar.gateNote;
  saveFileState(s);
  if (sonar.gateNote) log("sonar.gate-note", { file, note: sonar.gateNote });
  log("lander.handoff", { file, status: "accepted", sha: s.fixSha ?? s.sha });
  return { file, status: "accepted", gateNote: sonar.gateNote };
}

async function retryPush(d) {
  const { retryTransient } = await import("./resilience.mjs");
  return retryTransient(() => d.push(), { label: "git push", maxTries: config.maxTransientRetries });
}

/** One Sonar-driven fix round: the Converter fixes the added issues, local checks rerun, then a separate fix commit. */
async function sonarFixRound(file, s, sonar, d) {
  const ts = tsName(file);
  const name = baseName(file);
  try {
    await git(["checkout", "HEAD", "--", `target/${ts}`], { allowFail: true });
    const failure = `SonarCloud found issues this conversion added versus the original .js (${describeRegressions(sonar.regressions)}) on ${ts}:\n${describeIssues(sonar.issues)}`;
    const prompt = `Fix the problems below in ${ts} only. Keep behaviour identical, keep strict typing (no any, no @ts-ignore). Edit only ${ts}. Do not ask questions.\n\n${failure}`;
    const r = await d.convert(ts, { failure, lessons: [], promptOverride: prompt });
    const halt = haltReason(r);
    if (halt) return d.stop(halt);
    if (!r.ok) return undefined;
    if ((await d.enforceScope(file)).length) return undefined;
    const check = await d.check(ts, { baselinePath: file });
    if (!check.ok) { log("sonar.fix.local-check-failed", { file }); await git(["checkout", "HEAD", "--", `target/${ts}`], { allowFail: true }); return undefined; }
    const { commitPaths } = await import("./git.mjs");
    const sha = await commitPaths([`target/${ts}`], `Fix ${name} Sonar issues`);
    if (!sha) return undefined;
    await retryPush(d);
    return sha;
  } catch (e) {
    log("sonar.fix.failed", { file, error: e.message });
    return undefined;
  }
}

// ---- Reporter ---------------------------------------------------------------------------------

/** Writes the file's result line, then saves state and logs in a commit of their own (never mixed with source). */
export async function recordStep(file, d = { commitState, push }) {
  const s = loadFileState(file);
  if (!isTerminal(s)) return noop(s, "not finished");
  if (!s.reported) {
    log("file.result", { file, status: s.status, reason: s.reason, gateNote: s.gateNote, attempts: s.attempt });
    s.reported = true;
    saveFileState(s);
  }
  try {
    const sha = await d.commitState(`Save ${baseName(file)} crew progress`);
    if (sha) await d.push();
  } catch (e) {
    log("state-commit.failed", { file, error: e.message });
  }
  return { file, status: s.status };
}
