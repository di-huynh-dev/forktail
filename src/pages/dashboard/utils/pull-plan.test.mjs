import { test } from "node:test";
import assert from "node:assert/strict";
import { pullPlan } from "./pull-plan.ts";

const repository = (name, values = {}, extra = {}) => ({
  path: `/w/${name}`,
  name,
  busy: false,
  fetchError: null,
  status: {
    path: `/w/${name}`,
    root: `/w/${name}`,
    commonDir: `/w/${name}/.git`,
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
    lastFetch: { at: 1, failed: false },
    problem: null,
    error: null,
    ...values,
  },
  ...extra,
});
const behind = { behind: 2, upstreamHead: "b".repeat(40) };
const reasons = (plan) => Object.fromEntries(plan.skipped.map(({ name, reason }) => [name, reason]));

test("only a clean repository that is behind moves, with the commits it was shown with", () => {
  const plan = pullPlan([repository("storefront"), repository("orders-api", behind)]);
  assert.deepEqual(plan.ready, [
    {
      path: "/w/orders-api",
      name: "orders-api",
      branch: "main",
      source: "origin/main",
      head: "a".repeat(40),
      upstream: "b".repeat(40),
      shared: "/w/orders-api/.git",
      commits: 2,
      untracked: 0,
    },
  ]);
  assert.equal(plan.current, 1);
  assert.deepEqual(plan.skipped, []);
});

test("new files that Git does not track stay where they are and do not stop the pull", () => {
  const plan = pullPlan([repository("shop", { ...behind, changes: 3, untracked: 3 })]);
  assert.equal(plan.ready[0].untracked, 3);
  assert.deepEqual(reasons(pullPlan([repository("shop", { ...behind, changes: 3, untracked: 2 })])), {
    shop: "changes",
  });
});

test("every other repository is left alone, with its reason", () => {
  const plan = pullPlan([
    repository("missing", { problem: "missing", error: "gone" }),
    repository("busy", behind, { busy: true }),
    repository("offline", behind, { fetchError: "no route to host" }),
    repository("merging", { ...behind, operation: "merge" }),
    repository("conflicts", { ...behind, conflicts: 1, changes: 1 }),
    repository("detached", { ...behind, branch: null }),
    repository("bare", { bare: true }),
    repository("empty", { head: null }),
    repository("local", { upstream: null }),
    repository("deleted", { upstreamGone: true }),
    repository("diverged", { ...behind, ahead: 1 }),
    repository("dirty", { ...behind, changes: 1 }),
  ]);
  assert.deepEqual(plan.ready, []);
  assert.deepEqual(reasons(plan), {
    missing: "missing",
    busy: "busy",
    offline: "fetchFailed",
    merging: "operation",
    conflicts: "conflicts",
    detached: "detached",
    bare: "bare",
    empty: "empty",
    local: "noUpstream",
    deleted: "upstreamDeleted",
    diverged: "diverged",
    dirty: "changes",
  });
  assert.equal(plan.skipped.find(({ name }) => name === "offline").detail, "no route to host");
});

test("a repository that was not read, or whose upstream commit is unknown, never moves", () => {
  const plan = pullPlan([{ ...repository("unread"), status: null }, repository("unknown", { behind: 1 })]);
  assert.deepEqual(plan.ready, []);
  assert.deepEqual(reasons(plan), { unread: "unreadable", unknown: "unreadable" });
});

test("a folder that is gone or is no repository says so in plain words", () => {
  const plan = pullPlan([
    repository("gone", { problem: "missing", error: "Invalid or inaccessible path" }),
    repository("notes", { problem: "notRepository", error: "not a git repository" }),
    repository("locked", { problem: "unreadable", error: "permission denied" }),
  ]);
  assert.deepEqual(
    plan.skipped.map(({ reason, detail }) => [reason, detail]),
    [
      ["missing", null],
      ["notRepository", null],
      ["unreadable", "permission denied"],
    ],
  );
});
