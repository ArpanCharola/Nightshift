import test from "node:test";
import assert from "node:assert/strict";
import { orderFiles } from "../planner.mjs";
import { parseResetMs, looksLikeUsageLimit } from "../converter.mjs";
import { wordCount } from "../git.mjs";
import { resolve } from "node:path";

const p = (n) => resolve("/t/src", n);

test("planner puts leaf files first", () => {
  const src = { [p("a.js")]: "import b from './b'; import c from './c';", [p("b.js")]: "import c from './c';", [p("c.js")]: "" };
  const { order } = orderFiles(Object.keys(src), (f) => src[f]);
  assert.deepEqual(order, [p("c.js"), p("b.js"), p("a.js")]);
});

test("planner survives import cycles", () => {
  const src = { [p("a.js")]: "import './b';", [p("b.js")]: "import './a';" };
  assert.equal(orderFiles(Object.keys(src), (f) => src[f]).order.length, 2);
});

test("usage limit detection and reset parsing", () => {
  assert.ok(looksLikeUsageLimit("Claude usage limit reached"));
  assert.equal(parseResetMs("limit reached, resets in 2h 30m"), 150 * 60_000);
  assert.equal(parseResetMs("nothing here"), undefined);
});

test("commit message word count", () => {
  assert.equal(wordCount("Convert isAlpha to TypeScript"), 4);
});
