import { test } from "node:test";
import assert from "node:assert/strict";
import { filterCounts, shownGroups, shownPaths } from "./shown.ts";

const row = (name, values = {}, status = {}) => ({
  path: `/work/${name}`,
  name,
  hint: null,
  failed: 0,
  reviews: 0,
  status: { branch: "main", changes: 0, behind: 0, ahead: 0, conflicts: 0, operation: null, problem: null, ...status },
  ...values,
});
const groups = [
  {
    id: "acme",
    name: "acme",
    rows: [row("storefront"), row("orders-api", {}, { behind: 2, branch: "feature/Retry" })],
  },
  {
    id: null,
    name: null,
    rows: [row("notes", {}, { conflicts: 1, changes: 1 }), row("shop-tools", {}, { changes: 2 })],
  },
];
const view = (values = {}) => ({ filter: "all", search: "", group: "all", ...values });
const names = (shown) => shown.map((group) => group.rows.map(({ name }) => name));

test("without a filter every group keeps its rows in the saved order", () => {
  assert.deepEqual(names(shownGroups(groups, view())), [
    ["storefront", "orders-api"],
    ["notes", "shop-tools"],
  ]);
  assert.deepEqual(shownPaths(shownGroups(groups, view())), [
    "/work/storefront",
    "/work/orders-api",
    "/work/notes",
    "/work/shop-tools",
  ]);
});

test("a filter hides the groups it leaves empty", () => {
  const shown = shownGroups(groups, view({ filter: "behind" }));
  assert.deepEqual(names(shown), [["orders-api"]]);
  assert.equal(shown[0].name, "acme");
});

test("what needs attention is one list across the groups, the most urgent first", () => {
  const shown = shownGroups(groups, view({ filter: "attention" }));
  assert.deepEqual(names(shown), [["notes", "shop-tools", "orders-api"]]);
  assert.equal(shown[0].name, null);
});

test("the search looks at names, folders and branches, word by word", () => {
  assert.deepEqual(names(shownGroups(groups, view({ search: "  ORDERS " }))), [["orders-api"]]);
  assert.deepEqual(names(shownGroups(groups, view({ search: "work retry" }))), [["orders-api"]]);
  assert.deepEqual(names(shownGroups(groups, view({ search: "nothing" }))), []);
});

test("one group can be shown alone, and a group that was deleted shows everything again", () => {
  assert.deepEqual(names(shownGroups(groups, view({ group: "acme" }))), [["storefront", "orders-api"]]);
  assert.deepEqual(names(shownGroups(groups, view({ group: null }))), [["notes", "shop-tools"]]);
  assert.equal(names(shownGroups(groups, view({ group: "deleted" }))).length, 2);
});

test("the numbers beside the filters follow the group and the search, not the chosen filter", () => {
  const counts = filterCounts(groups, view({ filter: "behind", group: "acme" }));
  assert.deepEqual(counts.all, { count: 2, complete: true, unknown: 0 });
  assert.deepEqual(counts.behind, { count: 1, complete: true, unknown: 0 });
  assert.deepEqual(counts.uncommitted, { count: 0, complete: true, unknown: 0 });
  assert.equal(filterCounts(groups, view({ search: "notes" })).all.count, 1);
});
