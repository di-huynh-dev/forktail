import { test } from "node:test";
import assert from "node:assert/strict";
import { keepResult, readResults, sizeOf, totalLimit } from "./review-results.ts";

const finding = (values = {}) => ({
  id: "ai:plan:0",
  source: "ai",
  level: "must",
  path: "a.ts",
  line: 3,
  code: "let a;",
  set: "Team",
  rule: "R1",
  comment: "Use a type.",
  head: "abc",
  ...values,
});
const run = (values = {}) => ({
  id: "plan",
  head: "abc",
  ai: { provider: "claude", model: "sonnet", reasoning: "low" },
  setup: "1",
  parts: [{ files: ["a.ts"], state: "done", reason: null, rejected: [] }],
  found: [{ part: 0, old: false, finding: finding() }],
  count: 1,
  running: false,
  stopped: false,
  error: null,
  at: 5,
  ...values,
});
const mark = (values = {}) => ({ finding: finding(), text: "Mine", skipped: false, sent: "no", ...values });
const reread = (all) => readResults(JSON.stringify(all));

test("a result survives a restart, without the plan that only lived in memory", () => {
  const all = keepResult({}, "one", { run: run(), marks: [mark()] }, 7);
  assert.equal(all.one.run.id, "plan");
  const { one } = reread(all);
  assert.deepEqual(one, { at: 7, run: run({ id: "" }), marks: [mark()] });
});

test("broken data is left out and never stops the rest", () => {
  assert.deepEqual(readResults(null), {});
  assert.deepEqual(readResults("{"), {});
  assert.deepEqual(readResults("[1]"), {});
  const saved = {
    a: { at: 1, run: { parts: "x" }, marks: [] },
    b: { at: 1, run: null, marks: [mark(), { finding: null }, mark({ finding: finding({ line: "3" }) }), 4] },
    c: {
      at: 1,
      run: run({ found: [{ part: 0, old: false, finding: finding({ comment: 4 }) }, ...run().found] }),
      marks: 3,
    },
    d: null,
  };
  const all = readResults(JSON.stringify(saved));
  assert.deepEqual(Object.keys(all), ["b", "c"]);
  assert.equal(all.b.marks.length, 1);
  assert.deepEqual([all.c.run.found.length, all.c.marks], [1, []]);
});

test("the 50 most recent requests are kept and an empty one is dropped", () => {
  let all = {};
  for (let index = 0; index < 51; index++) all = keepResult(all, `r${index}`, { marks: [mark()] }, index);
  assert.equal(Object.keys(all).length, 50);
  assert.equal(all.r0, undefined);
  all = keepResult(all, "r1", { marks: [mark({ text: "Again" })] }, 60);
  all = keepResult(all, "new", { marks: [mark()] }, 61);
  assert.ok(all.r1 && !all.r2);
  assert.equal(keepResult(all, "r1", { marks: [] }, 62).r1, undefined);
});

test("large results push out the oldest ones, never the current one", () => {
  const big = (share) => ({ marks: [mark({ text: "x".repeat(totalLimit * share) })] });
  let all = keepResult({}, "old", big(0.6), 1);
  all = keepResult(all, "new", big(0.6), 2);
  assert.deepEqual(Object.keys(all), ["new"]);
  all = keepResult(all, "huge", big(1.2), 3);
  assert.deepEqual(Object.keys(all), ["huge"]);
  assert.ok(sizeOf(all) > totalLimit);
  assert.equal(sizeOf({}), 0);
});
