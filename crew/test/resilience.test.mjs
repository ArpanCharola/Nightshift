import test from "node:test";
import assert from "node:assert/strict";
import { isTransient, retryTransient } from "../resilience.mjs";
import { convert } from "../converter.mjs";
import { restartDelayMs } from "../supervisor.mjs";

test("provider stream errors, timeouts and network errors are transient", () => {
  for (const t of ["provider stream failed: Claude Code stopped before it answered", "ECONNRESET", "fetch failed", "SonarCloud x -> HTTP 503"]) assert.ok(isTransient(t), t);
  assert.ok(!isTransient("error TS2322: Type 'string' is not assignable to type 'number'"));
});

test("converter waits through transient failures and a usage limit without giving up", async () => {
  const script = [{ ok: false, transient: true }, { ok: false, limited: true, waitMs: 1000 }, { ok: false, transient: true }, { ok: true }];
  const naps = [];
  const r = await convert("f.js", {}, {
    once: async () => script.shift(),
    wait: async (ms) => { naps.push(`limit:${ms}`); return true; },
    nap: async (ms) => { naps.push(`nap:${ms}`); return true; }
  });
  assert.equal(r.ok, true);
  assert.deepEqual(naps, ["nap:30000", "limit:1000", "nap:60000"]);
});

test("converter reports aborted when the time budget ends during a wait", async () => {
  const r = await convert("f.js", {}, { once: async () => ({ ok: false, transient: true }), nap: async () => false });
  assert.equal(r.aborted, true);
});

test("network errors retry, other errors propagate at once", async () => {
  let n = 0;
  const waits = [];
  const v = await retryTransient(async () => { if (++n < 3) throw new Error("fetch failed"); return "ok"; }, { label: "t", wait: async (ms) => waits.push(ms) });
  assert.equal(v, "ok");
  assert.equal(waits.length, 2);
  await assert.rejects(retryTransient(async () => { throw new Error("HTTP 401"); }, { label: "t", wait: async () => {} }), /401/);
});

test("supervisor restart delay grows and is capped", () => {
  assert.deepEqual([1, 2, 3, 10].map(restartDelayMs), [5000, 10000, 20000, 300000]);
});
