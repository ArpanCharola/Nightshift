// Finding Tirion, the preflight, spawn errors and the circuit breaker.
import test from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { resolveTirion, tirionProblem } from "../tirion.mjs";
import { run } from "../proc.mjs";
import { convert, makeBreaker, stopCrew } from "../converter.mjs";
import { haltReason } from "../migrate.mjs";

const win = (env, present) => resolveTirion({ env, platform: "win32", exists: (p) => present.includes(p) });

test("TIRION_BIN wins over PATH and the install folder", () => {
  const found = win({ TIRION_BIN: "C:\\x\\t.exe", PATH: "C:\\bin", LOCALAPPDATA: "C:\\L" }, [join("C:\\bin", "tirion.exe")]);
  assert.equal(found.bin, "C:\\x\\t.exe");
  assert.equal(found.source, "TIRION_BIN");
});

test("without TIRION_BIN, tirion on PATH is used before the install folder", () => {
  const onPath = join("C:\\bin", "tirion.exe");
  const fallback = join("C:\\L", "Programs", "tirion", "tirion.exe");
  const found = win({ PATH: ["C:\\other", "C:\\bin"].join(";"), LOCALAPPDATA: "C:\\L" }, [onPath, fallback]);
  assert.deepEqual([found.bin, found.source], [onPath, "PATH"]);
});

test("with nothing on PATH, %LOCALAPPDATA%\\Programs\\tirion\\tirion.exe is used", () => {
  const fallback = join("C:\\L", "Programs", "tirion", "tirion.exe");
  const found = win({ PATH: "C:\\other", LOCALAPPDATA: "C:\\L" }, [fallback]);
  assert.deepEqual([found.bin, found.source], [fallback, "LOCALAPPDATA"]);
});

test("when Tirion is nowhere, the result says so and lists what was tried", () => {
  const found = win({ PATH: "C:\\other", LOCALAPPDATA: "C:\\L" }, []);
  assert.equal(found.source, "none");
  assert.equal(found.tried.length, 2);
});

test("preflight runs --version and passes when it exits 0", async () => {
  let seen;
  const problem = await tirionProblem({ bin: "t" }, { runner: async (bin, args) => { seen = [bin, ...args]; return { code: 0, stdout: "1.0", stderr: "" }; } });
  assert.equal(problem, undefined);
  assert.deepEqual(seen, ["t", "--version"]);
});

test("preflight gives a clear message when Tirion cannot start or exits non-zero", async () => {
  const noStart = await tirionProblem({ bin: "t" }, { runner: async () => ({ code: -1, stdout: "", stderr: "", spawnError: "ENOENT: spawn t ENOENT" }) });
  assert.match(noStart, /cannot be started.*ENOENT.*TIRION_BIN/s);
  const bad = await tirionProblem({ bin: "t" }, { runner: async () => ({ code: 3, stdout: "", stderr: "boom" }) });
  assert.match(bad, /--version.*failed.*exit 3.*boom/s);
});

test("spawning a program that does not exist reports spawnError", async () => {
  const r = await run("nightshift-no-such-program-xyz", ["--version"]);
  assert.match(r.spawnError, /ENOENT/);
  assert.notEqual(r.code, 0);
});

test("a spawn error is returned at once: no retry, no waiting, no breaker count", async () => {
  let calls = 0;
  const breaker = makeBreaker();
  const r = await convert("f.js", {}, {
    once: async () => { calls++; return { ok: false, spawnError: "ENOENT: x", ms: 5 }; },
    nap: async () => assert.fail("must not wait"),
    breaker
  });
  assert.equal(calls, 1);
  assert.equal(r.spawnError, "ENOENT: x");
  assert.equal(breaker.count, 0);
  assert.match(haltReason(r), /could not be started/);
});

test("5 fast failures in a row trip the breaker", async () => {
  const breaker = makeBreaker();
  const results = [];
  for (let i = 0; i < 5; i++) results.push(await convert(`f${i}.js`, {}, { once: async () => ({ ok: false, ms: 2000 }), breaker }));
  assert.deepEqual(results.map((x) => Boolean(x.tripped)), [false, false, false, false, true]);
  const last = results[4];
  assert.match(haltReason(last), /circuit breaker.*5 converter runs in a row/s);
});

test("the breaker ignores slow failures, successes, usage limits and transient errors", () => {
  const b = makeBreaker();
  for (let i = 0; i < 4; i++) assert.equal(b.record({ ok: false, ms: 1000 }), false);
  assert.equal(b.record({ ok: true, ms: 1000 }), false); // a success resets the count
  assert.equal(b.count, 0);
  for (let i = 0; i < 4; i++) b.record({ ok: false, ms: 1000 });
  assert.equal(b.record({ ok: false, ms: 31_000 }), false); // slow failure resets
  for (let i = 0; i < 10; i++) {
    assert.equal(b.record({ ok: false, limited: true, ms: 100 }), false);
    assert.equal(b.record({ ok: false, transient: true, ms: 100 }), false);
    assert.equal(b.record({ ok: false, timedOut: true, ms: 100 }), false);
  }
});

test("usage limits and transient errors still wait while the breaker is armed", async () => {
  const script = [{ ok: false, limited: true, ms: 100, waitMs: 1000 }, { ok: false, transient: true, ms: 100 }, { ok: true, ms: 100 }];
  const naps = [];
  const r = await convert("f.js", {}, {
    once: async () => script.shift(),
    wait: async (ms) => { naps.push(`limit:${ms}`); return true; },
    nap: async (ms) => { naps.push(`nap:${ms}`); return true; },
    breaker: makeBreaker({ limit: 2 })
  });
  assert.equal(r.ok, true);
  assert.deepEqual(naps, ["limit:1000", "nap:30000"]);
});

test("stopCrew exits with code 2", () => {
  let code;
  const orig = console.error;
  console.error = () => {};
  try { stopCrew("because", { exit: (c) => { code = c; } }); } finally { console.error = orig; }
  assert.equal(code, 2);
});
