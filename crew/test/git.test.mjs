// Tests that use a real temporary git repo: revert hygiene, resume after a kill, baseline comparison.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const scratch = mkdtempSync(join(tmpdir(), "ns-test-"));
process.env.NIGHTSHIFT_RUNS_DIR = join(scratch, "log-runs");
process.env.NIGHTSHIFT_STATE_DIR = join(scratch, "log-state");
Object.assign(process.env, { GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" });

const { config, ROOT } = await import("../config.mjs");
const G = await import("../git.mjs");
const F = await import("../filestate.mjs");
const M = await import("../migrate.mjs");
const J = await import("../judge.mjs");
const C = await import("../checker.mjs");

const FILE = "src/lib/a.js";
const TS = "src/lib/a.ts";
const sh = (cwd, ...args) => execFileSync("git", args, { cwd, encoding: "utf8" });

/** A fresh repo with a committed target/src/lib/a.js, state/ and runs/. config points at it. */
function repo(base = scratch) {
  const d = mkdtempSync(join(base, "repo-"));
  sh(d, "init", "-q", "-b", "main");
  mkdirSync(join(d, "target/src/lib"), { recursive: true });
  mkdirSync(join(d, "state"));
  mkdirSync(join(d, "runs"));
  writeFileSync(join(d, "target/src/lib/a.js"), "export default function a(x) { return x; }\n");
  writeFileSync(join(d, "state/s.json"), "{}\n");
  writeFileSync(join(d, "runs/log.jsonl"), "one\n");
  sh(d, "add", "-A");
  sh(d, "commit", "-q", "-m", "baseline commit for the test");
  Object.assign(config, { root: d, target: join(d, "target"), stateDir: join(d, "state"), runsDir: join(d, "runs") });
  return d;
}
const convertOnDisk = (d, body = "export default function a(x: string): string { return x; }\n") => {
  writeFileSync(join(d, "target/src/lib/a.ts"), body);
  rmSync(join(d, "target/src/lib/a.js"));
};
const filesOf = (d, sha) => sh(d, "show", "--name-only", "--format=", sha).split(/\r?\n/).filter(Boolean).sort();

// ---- 1. Revert -----------------------------------------------------------------------------------

test("a conversion commit holds the source files only, never state/ or runs/", async () => {
  const d = repo();
  convertOnDisk(d);
  writeFileSync(join(d, "state/s.json"), '{"changed":1}\n'); // dirty while converting
  writeFileSync(join(d, "runs/log.jsonl"), "one\ntwo\n");
  const sha = await G.commitConversion(FILE, "Convert a to TypeScript");
  assert.deepEqual(filesOf(d, sha), ["target/src/lib/a.js", "target/src/lib/a.ts"]);
  // the dirty state/logs are still uncommitted, so they get a commit of their own
  const stateSha = await G.commitState("Save a crew progress");
  assert.deepEqual(filesOf(d, stateSha), ["runs/log.jsonl", "state/s.json"]);
});

test("commitState never stages a key file, even one .gitignore does not cover", async () => {
  const d = repo();
  writeFileSync(join(d, "state/s.json"), '{"changed":1}\n');
  writeFileSync(join(d, "state/lessons.json.key"), "secret\n");
  writeFileSync(join(d, "runs/other.key"), "secret\n");
  const sha = await G.commitState("Save a crew progress");
  assert.deepEqual(filesOf(d, sha), ["state/s.json"]);
  assert.match(sh(d, "status", "--porcelain", "--untracked-files=all"), /lessons\.json\.key/, "the key is left untouched on disk");
  // a key alone is nothing to commit
  assert.equal(await G.commitState("Save a crew progress"), undefined);
});

test(".gitignore ignores key files", () => {
  const ignore = readFileSync(join(ROOT, ".gitignore"), "utf8").split(/\r?\n/);
  assert.ok(ignore.includes("*.key") && ignore.includes("state/*.key"));
});

test("revert works even though the log changed after the conversion commit", async () => {
  const d = repo();
  convertOnDisk(d);
  const sha = await G.commitConversion(FILE, "Convert a to TypeScript");
  writeFileSync(join(d, "runs/log.jsonl"), "one\ntwo\nthree\n"); // logs keep growing (uncommitted)
  await G.commitState("Save a crew progress");
  writeFileSync(join(d, "runs/log.jsonl"), "one\ntwo\nthree\nfour\n"); // and are dirty again during the revert
  await G.revertCommits([sha], "Revert a TypeScript conversion");
  assert.ok(existsSync(join(d, "target/src/lib/a.js")));
  assert.ok(!existsSync(join(d, "target/src/lib/a.ts")));
  assert.equal(readFileSync(join(d, "runs/log.jsonl"), "utf8"), "one\ntwo\nthree\nfour\n", "the log is untouched by the revert");
});

test("a Sonar fix commit is reverted together with the conversion, newest first", async () => {
  const d = repo();
  convertOnDisk(d);
  const sha = await G.commitConversion(FILE, "Convert a to TypeScript");
  writeFileSync(join(d, "target/src/lib/a.ts"), "export default function a(x: string): string { return x + ''; }\n");
  const fix = await G.commitPaths(["target/src/lib/a.ts"], "Fix a Sonar issues");
  assert.deepEqual(filesOf(d, fix), ["target/src/lib/a.ts"]);
  await G.revertCommits([fix, sha], "Revert a TypeScript conversion");
  assert.ok(existsSync(join(d, "target/src/lib/a.js")));
  assert.ok(!existsSync(join(d, "target/src/lib/a.ts")));
});

test("commit messages must be 4 to 7 words", async () => {
  const d = repo();
  convertOnDisk(d);
  await assert.rejects(G.commitConversion(FILE, "Convert a"), /4-7 words/);
  await assert.rejects(G.commitConversion(FILE, "one two three four five six seven eight"), /4-7 words/);
  void d;
});

// ---- 2. Resume ----------------------------------------------------------------------------------

const baseDeps = (overrides = {}) => ({
  ...M.realDeps,
  recallLessons: async () => [],
  recordLesson: async () => {},
  baselineCounts: async () => ({}),
  enforceScope: async () => [],
  ...overrides
});

test("killed mid-file: a .ts that is not on HEAD is restored and the file is redone, never skipped", async () => {
  const d = repo();
  convertOnDisk(d, "export default function a(x: string) { /* half written */\n"); // what a kill leaves behind
  assert.equal((await G.headState(FILE)).converted, false);
  let sawRestoredTree = false;
  const deps = baseDeps({
    convert: async () => {
      sawRestoredTree = existsSync(join(d, "target/src/lib/a.js")) && !existsSync(join(d, "target/src/lib/a.ts"));
      convertOnDisk(d);
      return { ok: true };
    }
  });
  const r = await M.convertStep(FILE, 1, deps);
  assert.ok(sawRestoredTree, "the half-done .ts was removed and the .js restored before converting");
  assert.equal(r.converted, true);
  assert.notEqual(F.loadFileState(FILE).status, "skipped");
});

test("a converter that cannot start stops the crew: no attempt, no rejection, no commit", async () => {
  const d = repo();
  const before = sh(d, "rev-parse", "HEAD");
  const stops = [];
  const deps = baseDeps({ convert: async () => ({ ok: false, spawnError: "ENOENT: spawn tirion ENOENT" }), stop: (why) => { stops.push(why); return { stopped: true }; } });
  const r = await M.convertStep(FILE, 1, deps);
  assert.equal(r.stopped, true);
  assert.match(stops[0], /could not be started.*ENOENT/);
  const s = F.loadFileState(FILE);
  assert.notEqual(s.status, "rejected");
  assert.equal(s.attempt, 0);
  assert.equal(sh(d, "rev-parse", "HEAD"), before);
});

test("a tripped circuit breaker stops the crew without rejecting the file", async () => {
  repo();
  const stops = [];
  const deps = baseDeps({ convert: async () => ({ ok: false, tripped: true, trippedReason: "5 converter runs in a row failed", output: "bad flag" }), stop: (why) => { stops.push(why); return { stopped: true }; } });
  await M.convertStep(FILE, 1, deps);
  assert.match(stops[0], /circuit breaker.*bad flag/s);
  assert.notEqual(F.loadFileState(FILE).status, "rejected");
  assert.equal(F.loadFileState(FILE).attempt, 0);
});

test("a .ts that is on HEAD with the .js gone is skipped as already converted", async () => {
  const d = repo();
  convertOnDisk(d);
  await G.commitConversion(FILE, "Convert a to TypeScript");
  const r = await M.convertStep(FILE, 1, baseDeps({ convert: async () => assert.fail("must not convert again") }));
  assert.equal(r.noop, "already converted");
  assert.equal(F.loadFileState(FILE).status, "skipped");
});

const landDeps = (calls, verdict) =>
  baseDeps({
    commit: async () => { calls.push("commit"); return "newsha"; },
    push: async () => { calls.push("push"); },
    head: async () => "headsha",
    verifyCommit: async (sha) => { calls.push(`verify:${sha}`); return verdict; },
    revertCommits: async (shas) => { calls.push(`revert:${shas.join(",")}`); },
    restore: async () => {},
    convert: async () => ({ ok: false }), // the Sonar fix round must never reach a real Tirion in tests
    headState: async () => ({ converted: false })
  });
const passedState = (extra) => {
  const s = { ...F.freshState(FILE), passed: true, sonarBaseline: {}, ...extra };
  F.saveFileState(s);
};

test("killed after push but before the Sonar verdict: the pushed commit is verified on resume, not recommitted", async () => {
  repo();
  passedState({ stage: "pushed", sha: "abc123" });
  const calls = [];
  const r = await M.landStep(FILE, landDeps(calls, { ok: true, ran: true, issues: [], regressions: [] }));
  assert.deepEqual(calls, ["verify:abc123"]);
  assert.equal(r.status, "accepted");
  assert.equal(F.loadFileState(FILE).status, "accepted");
});

test("killed after commit but before push: it pushes, then verifies that same commit", async () => {
  repo();
  passedState({ stage: "committed", sha: "abc123" });
  const calls = [];
  await M.landStep(FILE, landDeps(calls, { ok: true, ran: true, issues: [], regressions: [] }));
  assert.deepEqual(calls, ["push", "verify:abc123"]);
});

test("a failed verdict reverts the source commit only and rejects the file with the reason", async () => {
  repo();
  passedState({ stage: "pushed", sha: "abc123" });
  const calls = [];
  const verdict = { ok: false, ran: true, issues: [], regressions: [{ rule: "S1", before: 0, after: 2 }], gateNote: "gate ERROR" };
  const r = await M.landStep(FILE, landDeps(calls, verdict));
  assert.ok(calls.includes("revert:abc123"));
  assert.equal(r.status, "rejected");
  assert.match(F.loadFileState(FILE).reason, /S1: 0 -> 2/);
});

test("a Sonar check that cannot run is not a pass", async () => {
  repo();
  passedState({ stage: "pushed", sha: "abc123" });
  const r = await M.landStep(FILE, landDeps([], { ok: false, ran: false, error: "no network", issues: [], regressions: [] }));
  assert.equal(r.status, "rejected");
  assert.match(F.loadFileState(FILE).reason, /could not run/);
});

test("an exception in one file rejects that file and does not escape", async () => {
  repo();
  const r = await M.guard(FILE, "converter", async () => { throw new Error("boom"); }, baseDeps({ restore: async () => {}, headState: async () => ({ converted: false }) }));
  assert.equal(r.status, "rejected");
  assert.match(F.loadFileState(FILE).reason, /boom/);
});

// ---- 3. Baseline --------------------------------------------------------------------------------

test("counts per rule: only added issues are regressions", () => {
  assert.deepEqual(J.regressions({ S1: 2 }, { S1: 2 }), []);
  assert.deepEqual(J.regressions({ S1: 2 }, { S1: 1 }), []);
  assert.deepEqual(J.regressions({ S1: 2 }, { S1: 3 }), [{ rule: "S1", before: 2, after: 3 }]);
  assert.deepEqual(J.regressions({}, { S9: 1 }), [{ rule: "S9", before: 0, after: 1 }]);
  const js = J.countByRule([{ rule: "javascript:S1" }, { rule: "javascript:S1" }], (i) => i.rule);
  const ts = J.countByRule([{ rule: "typescript:S1" }, { rule: "typescript:S1" }], (i) => i.rule);
  assert.deepEqual(js, ts);
});

test("a gate failing for inherited code is accepted but reported with the failing condition", () => {
  const gate = { ok: false, status: "ERROR", failed: ["new_violations=5"] };
  const issues = [{ rule: "typescript:S1" }, { rule: "typescript:S1" }];
  const v = J.judgeSonar({ gate, issues, baselineCounts: { S1: 2 } });
  assert.equal(v.ok, true);
  assert.match(v.gateNote, /inherited code/);
  assert.match(v.gateNote, /new_violations=5/);
});

test("a gate failing together with added issues rejects", () => {
  const gate = { ok: false, status: "ERROR", failed: ["new_violations=5"] };
  const v = J.judgeSonar({ gate, issues: [{ rule: "typescript:S1" }, { rule: "typescript:S2" }], baselineCounts: { S1: 1 } });
  assert.equal(v.ok, false);
  assert.deepEqual(v.regressions, [{ rule: "S2", before: 0, after: 1 }]);
});

test("a passing gate with issues the .js already had is accepted with no note", () => {
  const v = J.judgeSonar({ gate: { ok: true, status: "OK", failed: [] }, issues: [{ rule: "typescript:S1" }], baselineCounts: { S1: 1 } });
  assert.equal(v.ok, true);
  assert.equal(v.gateNote, undefined);
});

test("local sonarjs lint compares with the original .js on HEAD (real eslint)", async () => {
  // The repo must live under ROOT so eslint's base path covers it.
  const base = mkdtempSync(join(ROOT, ".tmp-test-"));
  try {
    const d = repo(base);
    const original = "export default function a(x) {\n  if (x) { return 1; } else if (x) { return 2; }\n  return 3;\n}\n";
    writeFileSync(join(d, "target/src/lib/a.js"), original);
    sh(d, "add", "-A");
    sh(d, "commit", "-q", "-m", "original with one sonarjs issue");
    // Same issue kept: inherited, so it passes.
    writeFileSync(join(d, "target/src/lib/a.ts"), "export default function a(x: boolean): number {\n  if (x) { return 1; } else if (x) { return 2; }\n  return 3;\n}\n");
    const same = await C.runSonarLint(TS, FILE);
    assert.equal(same.ran, true, same.detail);
    assert.equal(same.ok, true, same.detail);
    // One more of the same rule: the conversion added it, so it fails.
    writeFileSync(join(d, "target/src/lib/a.ts"), "export default function a(x: boolean): number {\n  if (x) { return 1; } else if (x) { return 2; }\n  if (x) { return 4; } else if (x) { return 5; }\n  return 3;\n}\n");
    const worse = await C.runSonarLint(TS, FILE);
    assert.equal(worse.ran, true, worse.detail);
    assert.equal(worse.ok, false);
    assert.match(worse.detail, /no-identical-conditions: 1 -> 2/);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test.after(() => rmSync(scratch, { recursive: true, force: true }));
