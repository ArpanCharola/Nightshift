import test from "node:test";
import assert from "node:assert/strict";
import { polish } from "../polish.mjs";

/** Fake dependencies: no issues on SonarCloud, a few converted files, every call recorded. */
function fakes(over = {}) {
  const calls = [];
  const saved = [];
  const deps = {
    openTsIssues: async () => [],
    listTsFiles: () => ["target/src/a.ts", "target/src/b.ts"],
    loadReviewed: () => [],
    saveReviewed: (r) => saved.push([...r]),
    convert: async (ts) => { calls.push(["convert", ts]); return { ok: true }; },
    checkFile: async () => ({ ok: true }),
    commitPaths: async (paths, msg) => { calls.push(["commit", paths[0], msg]); return `sha-${paths[0]}`; },
    push: async () => { calls.push(["push"]); },
    verifyCommit: async () => ({ ok: true }),
    revertCommits: async (shas) => { calls.push(["revert", shas[0]]); },
    commitState: async () => undefined,
    git: async (args) => { calls.push(["git", ...args]); return { code: 0 }; },
    pastDeadline: () => false,
    log: () => {},
    ...over
  };
  return { deps, calls, saved };
}

test("type review starts when no issues are left and commits each tightened file", async () => {
  const { deps, calls, saved } = fakes();
  const r = await polish(deps);
  assert.deepEqual(calls.filter((c) => c[0] === "convert").map((c) => c[1]), ["src/a.ts", "src/b.ts"]);
  assert.deepEqual(calls.filter((c) => c[0] === "commit").map((c) => c[2]), ["Tighten types in a", "Tighten types in b"]);
  assert.deepEqual(saved.at(-1), ["target/src/a.ts", "target/src/b.ts"]);
  assert.deepEqual(r, { fixed: 2, attempted: 2 });
});

test("type review skips files already reviewed, and an unchanged file makes no commit", async () => {
  const { deps, calls } = fakes({ loadReviewed: () => ["target/src/a.ts"], commitPaths: async () => undefined });
  await polish(deps);
  assert.deepEqual(calls.filter((c) => c[0] === "convert").map((c) => c[1]), ["src/b.ts"]);
  assert.ok(!calls.some((c) => c[0] === "push"));
});

test("type review does not start while issues are open to try", async () => {
  const issue = { file: "target/src/a.ts", rule: "x:S1", severity: "MAJOR", message: "m" };
  let n = 0;
  const { deps, calls } = fakes({ openTsIssues: async () => (n++ < 3 ? [issue] : []), commitPaths: async () => undefined });
  await polish(deps);
  // two fix tries on a.ts, then the issue is exhausted: no type review of other files
  assert.equal(calls.filter((c) => c[0] === "convert").length, 2);
});

test("type review reverts a worse commit and restores a failed check", async () => {
  const { deps, calls } = fakes({
    verifyCommit: async () => ({ ok: false, regressions: ["S1"] }),
    checkFile: async (ts) => ({ ok: ts !== "src/b.ts" })
  });
  const r = await polish(deps);
  assert.deepEqual(calls.filter((c) => c[0] === "revert"), [["revert", "sha-target/src/a.ts"]]);
  assert.ok(calls.some((c) => c[0] === "git" && c[1] === "checkout" && c.includes("target/src/b.ts")));
  assert.deepEqual(r, { fixed: 0, attempted: 1 });
});

test("type review stops at the deadline", async () => {
  let converts = 0;
  const { deps } = fakes({
    convert: async () => { converts++; return { ok: true }; },
    commitPaths: async () => undefined
  });
  let late = false;
  deps.pastDeadline = () => late;
  deps.convert = async () => { converts++; late = true; return { ok: true }; };
  await polish(deps);
  assert.equal(converts, 1);
  const { deps: d2 } = fakes({ pastDeadline: () => true, convert: async () => { throw new Error("must not run"); } });
  await polish(d2);
});
