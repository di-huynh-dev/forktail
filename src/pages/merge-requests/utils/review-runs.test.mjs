import { test } from "node:test";
import assert from "node:assert/strict";
import { applyEvent, begin, createRuns, findingsOf, progressOf, settle } from "./review-runs.ts";

const finding = (path, level = "must", values = {}) => ({
  path,
  line: 3,
  code: `code of ${path}`,
  set: "Team",
  rule: "R1",
  level,
  comment: `about ${path}`,
  ...values,
});
const plan = (count = 3, values = {}) => ({
  id: "plan",
  head: "abc",
  ai: { provider: "claude", model: "sonnet", reasoning: "low" },
  setup: "1",
  parts: Array.from({ length: count }, (_, index) => [`${index}.ts`]),
  ...values,
});
const play = (run, ...events) => events.reduce(applyEvent, run);
const started = (part) => ({ kind: "started", part });
const found = (part, ...findings) => ({ kind: "findings", part, findings });
const done = (part, rejected = []) => ({ kind: "done", part, rejected });
const failed = (part, reason = "limit") => ({ kind: "failed", part, reason, rejected: [] });
const paths = (run) => findingsOf(run).map(({ path }) => path);
const comments = (run) => findingsOf(run).map(({ comment }) => comment);

test("while it runs new findings go to the end and only a finished review is sorted by level", () => {
  let run = play(begin(plan(2)), started(0), found(0, finding("a.ts", "hint")), started(1), found(1, finding("b.ts")));
  run = play(run, found(0, finding("c.ts", "should")));
  assert.deepEqual(paths(run), ["a.ts", "b.ts", "c.ts"]);
  assert.deepEqual(progressOf(run), { done: 0, failed: 0, total: 2 });
  run = settle(play(run, done(0), done(1)));
  assert.deepEqual(paths(run), ["b.ts", "c.ts", "a.ts"]);
  assert.equal(new Set(findingsOf(run).map(({ id }) => id)).size, 3);
});

test("a finished review lists findings of one level in the order of the parts", () => {
  const run = play(
    begin(plan(2)),
    found(1, finding("b.ts")),
    found(0, finding("a.ts", "hint"), finding("a.ts", "must", { code: "other" })),
    done(1),
    done(0),
  );
  assert.deepEqual(paths(run), ["b.ts", "a.ts", "a.ts"]);
  assert.deepEqual(
    findingsOf(settle(run)).map(({ path, level }) => [path, level]),
    [
      ["a.ts", "must"],
      ["b.ts", "must"],
      ["a.ts", "hint"],
    ],
  );
});

test("a finding keeps what the AI said, where and for which version", () => {
  const [first] = findingsOf(play(begin(plan(1)), found(0, finding("a.ts", "must", { line: null, rule: null }))));
  assert.deepEqual(first, {
    id: "ai:plan:0",
    source: "ai",
    level: "must",
    path: "a.ts",
    line: null,
    code: "code of a.ts",
    set: "Team",
    rule: null,
    comment: "about a.ts",
    head: "abc",
  });
});

test("running a failed part again replaces only the findings of that part", () => {
  let run = play(begin(plan(2)), found(0, finding("0.ts")), done(0), found(1, finding("1.ts")), failed(1));
  run = settle(run);
  assert.deepEqual(progressOf(run), { done: 1, failed: 1, total: 2 });
  run = play({ ...run, running: true }, started(1));
  assert.deepEqual(paths(run), ["0.ts", "1.ts"]);
  const other = finding("1.ts", "must", { code: "new", line: 90, comment: "new" });
  const again = settle(play(run, found(1, other), done(1)));
  assert.deepEqual(comments(again), ["about 0.ts", "new"]);
  assert.deepEqual(progressOf(again), { done: 2, failed: 0, total: 2 });
  assert.deepEqual(paths(settle(play(run, started(1), done(1)))), ["0.ts"]);
});

test("a second review keeps every old finding in its place until it is over", () => {
  const before = findingsOf(
    settle(
      play(
        begin(plan(2)),
        found(0, finding("0.ts"), finding("0.ts", "must", { code: "gone", line: 40 })),
        done(0),
        found(1, finding("1.ts")),
        done(1),
      ),
    ),
  );
  const [first, gone, last] = before;
  let run = begin(plan(2, { id: "next", head: "def" }), before);
  assert.deepEqual(findingsOf(run), before);
  run = play(run, started(0), found(0, finding("0.ts", "hint", { line: 5, comment: "in other words" })), done(0));
  const during = findingsOf(run);
  assert.deepEqual(
    [during[0].id, during[0].comment, during[0].line, during[0].head],
    [first.id, "in other words", 5, "def"],
  );
  assert.deepEqual([during[1], during[2]], [gone, last]);
  run = settle(play(run, started(1), failed(1)));
  assert.deepEqual(
    findingsOf(run).map(({ id, head }) => [id, head]),
    [
      [last.id, "abc"],
      [first.id, "def"],
    ],
  );
});

test("an old finding is used once, so two new ones on equal lines stay two", () => {
  const equal = (line) => finding("0.ts", "must", { code: "log(a);", line });
  const before = findingsOf(settle(play(begin(plan(1)), found(0, equal(3)), done(0))));
  const run = play(begin(plan(1, { id: "next" }), before), found(0, equal(3), equal(20)), done(0));
  assert.deepEqual(
    findingsOf(settle(run)).map(({ id, line }) => [id, line]),
    [
      ["ai:plan:0", 3],
      ["ai:next:1", 20],
    ],
  );
});

function fake() {
  const calls = [];
  const kept = {};
  const api = {
    run(args, onEvent) {
      const call = { args, onEvent };
      calls.push(call);
      return new Promise((resolve, reject) => Object.assign(call, { resolve, reject }));
    },
    cancel: (id) => calls.push({ cancelled: id }),
  };
  const store = { get: (key) => kept[key] ?? null, set: (key, run) => (kept[key] = run) };
  return { calls, kept, runs: createRuns(api, store, () => 42) };
}
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

test("a review keeps going when nobody looks at it, is kept at the end and says so once", async () => {
  const { calls, kept, runs } = fake();
  const ended = [];
  let changes = 0;
  const stop = runs.subscribe(() => changes++);
  runs.start("one", plan(1), [], (run) => ended.push(run));
  assert.equal(runs.get("one").running, true);
  assert.deepEqual(kept, {});
  assert.deepEqual(calls[0].args, { id: "plan", parts: null });
  calls[0].onEvent(found(0, finding("a.ts")));
  calls[0].onEvent(done(0));
  calls[0].resolve();
  await settled();
  assert.equal(runs.get("one").running, false);
  assert.equal(runs.get("one"), kept.one);
  assert.equal(kept.one.at, 42);
  assert.equal(ended.length, 1);
  assert.deepEqual(paths(ended[0]), ["a.ts"]);
  assert.ok(changes >= 4);
  stop();
  assert.equal(runs.get("two"), null);
});

test("stopping one review keeps its findings and does not touch the other", async () => {
  const { calls, runs } = fake();
  const ended = [];
  runs.start("one", plan(3), [], () => ended.push("one"));
  runs.start("two", { ...plan(1), id: "other" }, [], () => ended.push("two"));
  calls[0].onEvent(started(0));
  calls[0].onEvent(found(0, finding("a.ts")));
  runs.stop("one");
  assert.deepEqual(calls[2], { cancelled: "plan" });
  calls[0].reject("cancelled");
  await settled();
  const run = runs.get("one");
  assert.deepEqual([run.running, run.stopped, paths(run)], [false, true, ["a.ts"]]);
  assert.deepEqual(progressOf(run), { done: 0, failed: 0, total: 3 });
  assert.equal(runs.get("two").running, true);
  assert.deepEqual(ended, []);
  runs.stop("missing");
});

test("the parts that did not finish run again under the same plan", async () => {
  const { calls, runs } = fake();
  runs.start("one", plan(3), [], () => {});
  calls[0].onEvent(done(0));
  calls[0].onEvent(failed(1));
  calls[0].resolve();
  await settled();
  runs.again("one", () => {});
  assert.deepEqual(calls[1].args, { id: "plan", parts: [1, 2] });
  assert.equal(runs.get("one").running, true);
  runs.again("one", () => {});
  assert.equal(calls.length, 2);
});

test("a kept result whose plan is gone cannot run again", () => {
  const { calls, kept, runs } = fake();
  kept.one = settle(play(begin(plan(1, { id: "" })), failed(0)));
  runs.again("one", () => {});
  assert.equal(calls.length, 0);
});

test("events of a review that was replaced are ignored", async () => {
  const { calls, runs } = fake();
  runs.start("one", plan(1), [], () => {});
  calls[0].resolve();
  await settled();
  runs.start("one", { ...plan(1), id: "second" }, [], () => {});
  calls[0].onEvent(found(0, finding("late.ts")));
  assert.deepEqual(paths(runs.get("one")), []);
});
