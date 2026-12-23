import { test } from "node:test";
import assert from "node:assert/strict";
import { byUrgency, countRows, matchesFilter, reasonsOf } from "./attention.ts";

const status = (values = {}) => ({
  path: "/w/a",
  root: "/w/a",
  commonDir: "/w/a/.git",
  bare: false,
  branch: "main",
  head: "a".repeat(40),
  upstream: "origin/main",
  upstreamHead: null,
  upstreamGone: false,
  ahead: 0,
  behind: 0,
  changes: 0,
  untracked: 0,
  conflicts: 0,
  operation: null,
  lastFetch: null,
  problem: null,
  error: null,
  ...values,
});
const row = (name, values = {}, network = {}) => ({
  path: `/w/${name}`,
  name,
  status: values && status({ path: `/w/${name}`, root: `/w/${name}`, ...values }),
  failed: 0,
  reviews: 0,
  ...network,
});
const names = (rows) => rows.map(({ name }) => name);

const sample = [
  row("storefront"),
  row("orders-api", { behind: 2 }),
  row("payments-api", { changes: 1 }),
  row("inventory", { ahead: 1, behind: 1 }),
  row("notifications", { changes: 2, conflicts: 1, operation: "merge" }),
  row("reports", { problem: "missing", error: "gone" }),
];

test("the sample workspace has six rows and five that need attention, the worst first", () => {
  assert.equal(sample.length, 6);
  assert.deepEqual(names(byUrgency(sample.filter((item) => matchesFilter(item, "attention")))), [
    "reports",
    "notifications",
    "inventory",
    "payments-api",
    "orders-api",
  ]);
});

test("a repository with several problems keeps all its reasons and counts once", () => {
  const busy = row("shop", { changes: 3, conflicts: 1, operation: "rebase", ahead: 1, behind: 4 }, { failed: 2 });
  assert.deepEqual(reasonsOf(busy), ["conflict", "operation", "diverged", "uncommitted", "behind", "pipeline"]);
  assert.deepEqual(countRows([busy], "attention"), { count: 1, complete: true, unknown: 0 });
  assert.deepEqual(countRows([busy], "pipelines"), { count: 1, complete: true, unknown: 0 });
});

test("a failed fetch asks for attention after what is stopped and before the counts it makes old", () => {
  assert.deepEqual(reasonsOf(row("shop", { behind: 1, conflicts: 1 }, { fetchFailed: true })), [
    "conflict",
    "fetch",
    "behind",
  ]);
});

test("a repository that is only ahead, or was not read yet, does not ask for attention", () => {
  assert.deepEqual(reasonsOf(row("shop", { ahead: 3 })), []);
  assert.deepEqual(reasonsOf(row("shop", null)), []);
  assert.equal(matchesFilter(row("shop", null), "all"), true);
});

test("answers from the network rank after every local reason, so late answers only add rows at the end", () => {
  const rows = [
    row("review", {}, { reviews: 4 }),
    row("pipeline", {}, { failed: 1 }),
    row("behind", { behind: 1 }),
    row("changes", { changes: 1 }, { failed: 3, reviews: 3 }),
  ];
  assert.deepEqual(names(byUrgency(rows)), ["changes", "behind", "pipeline", "review"]);
});

test("rows with the same reason keep their saved order", () => {
  const rows = [row("b", { changes: 1 }), row("a", { changes: 9 }), row("c", { changes: 1 })];
  assert.deepEqual(names(byUrgency(rows)), ["b", "a", "c"]);
});

test("every filter answers one question", () => {
  const rows = [...sample, row("web", {}, { failed: 1 }), row("app", { changes: 1 }, { reviews: 2 })];
  const shown = (filter) => names(rows.filter((item) => matchesFilter(item, filter)));
  assert.deepEqual(shown("uncommitted"), ["payments-api", "notifications", "app"]);
  assert.deepEqual(shown("behind"), ["orders-api", "inventory"]);
  assert.deepEqual(shown("pipelines"), ["web"]);
  assert.deepEqual(shown("review"), ["app"]);
  assert.equal(shown("all").length, 8);
});

test("a number is only final once every row it depends on was read", () => {
  const rows = [
    row("a", { changes: 1 }, { failed: 1, reviews: null }),
    row("b", null, { failed: null, reviews: null }),
  ];
  assert.deepEqual(countRows(rows, "all"), { count: 2, complete: true, unknown: 0 });
  assert.deepEqual(countRows(rows, "uncommitted"), { count: 1, complete: false, unknown: 0 });
  assert.deepEqual(countRows(rows, "pipelines"), { count: 1, complete: false, unknown: 0 });
  assert.deepEqual(countRows(rows, "review"), { count: 0, complete: false, unknown: 0 });
  assert.deepEqual(countRows([rows[0]], "uncommitted"), { count: 1, complete: true, unknown: 0 });
  assert.deepEqual(countRows([rows[0]], "attention"), { count: 1, complete: false, unknown: 0 });
});

test("a source that could not be read is unknown, not zero", () => {
  const rows = [
    row("a", {}, { unknown: ["pipelines"] }),
    row("b", { changes: 1 }, { unknown: ["pipelines", "review"] }),
  ];
  assert.deepEqual(countRows(rows, "pipelines"), { count: 0, complete: true, unknown: 2 });
  assert.deepEqual(countRows(rows, "review"), { count: 0, complete: true, unknown: 1 });
  assert.deepEqual(countRows(rows, "attention"), { count: 1, complete: true, unknown: 1 });
  assert.equal(countRows(rows, "uncommitted").unknown, 0);
});
