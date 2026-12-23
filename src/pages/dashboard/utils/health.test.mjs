import { test } from "node:test";
import assert from "node:assert/strict";
import { healthOf, nextStep, runHealthAction } from "./health.ts";

const now = Date.UTC(2026, 11, 23);
const at = (hours) => now / 1000 - hours * 3600;
const status = (values = {}) => ({
  bare: false,
  branch: "dev",
  head: "a",
  upstream: "origin/dev",
  upstreamGone: false,
  ahead: 0,
  behind: 0,
  conflicts: 0,
  operation: null,
  lastFetch: { at: at(1), failed: false },
  shallow: false,
  problem: null,
  ...values,
});
const health = (values, more = {}) =>
  healthOf({ status: values && status(values), fetchError: null, stale: [], now, ...more });
const read = (values, more) => health(values, more).map(({ id, action }) => `${id}:${action?.kind ?? "-"}`);

test("a repository in order, or not read yet, has nothing to explain", () => {
  assert.deepEqual(read({}), []);
  assert.deepEqual(read(null), []);
  assert.deepEqual(read({ problem: "missing" }), []);
});

test("the reasons come in the order they need solving: conflict, operation, old data, then sync", () => {
  const found = read(
    { conflicts: 2, operation: "merge", ahead: 1, behind: 3, shallow: true },
    { fetchError: "offline", stale: [{ id: "s", createdAt: at(24 * 20) }] },
  );
  assert.deepEqual(found, [
    "conflict:open",
    "operation:open",
    "fetchFailed:fetch",
    "shallow:unshallow",
    "diverged:compare",
    "stashes:stashes",
  ]);
});

test("a branch that went apart is compared, never pulled", () => {
  const [diverged, ...others] = health({ ahead: 1, behind: 3 });
  assert.deepEqual(others, []);
  assert.deepEqual(diverged.action, { kind: "compare", base: "refs/heads/dev", compare: "refs/remotes/origin/dev" });
  assert.deepEqual(diverged.values, { ahead: 1, behind: 3, upstream: "origin/dev" });
  assert.deepEqual(read({ behind: 3 }), ["behind:pull"]);
  assert.deepEqual(read({ behind: 3, operation: "rebase" }), ["operation:open", "behind:-"]);
  assert.deepEqual(read({ ahead: 2 }), ["ahead:open"]);
});

test("a missing upstream is explained by its cause, and a branch without one is not a warning", () => {
  assert.deepEqual(read({ upstreamGone: true }), ["upstreamGone:fetch"]);
  const [local] = health({ upstream: null });
  assert.equal(local.id, "noUpstream");
  assert.equal(local.tone, "info");
  assert.deepEqual(local.action, { kind: "upstream", branch: "dev" });
  assert.deepEqual(read({ upstream: null, branch: null }), []);
  assert.deepEqual(read({ upstream: null, head: null }), []);
  assert.deepEqual(read({ bare: true, upstream: null }), []);
});

test("old numbers are named as old: a failed, missing or week-old fetch", () => {
  assert.deepEqual(read({ lastFetch: { at: at(1), failed: true } }), ["fetchFailed:fetch"]);
  assert.deepEqual(read({ lastFetch: null }), ["neverFetched:fetch"]);
  assert.deepEqual(read({ lastFetch: { at: at(24 * 8), failed: false } }), ["staleFetch:fetch"]);
  assert.deepEqual(read({ lastFetch: { at: at(24 * 6), failed: false } }), []);
  assert.deepEqual(read({ lastFetch: null, upstream: null }), ["noUpstream:upstream"]);
});

test("a row offers one next step: the most serious reason first, and only a fetch when nothing is wrong", () => {
  const next = (values, more) => nextStep(health(values, more))?.id ?? null;
  assert.equal(next({}), null);
  assert.equal(next({ ahead: 2 }), null);
  assert.equal(next({ upstream: null }), null);
  assert.equal(next({ lastFetch: null }), "neverFetched");
  assert.equal(next({ behind: 2 }), "behind");
  assert.equal(next({ behind: 2, lastFetch: { at: at(24 * 8), failed: false } }), "behind");
  assert.equal(next({ behind: 2, conflicts: 1 }), "conflict");
  assert.equal(next({ behind: 2 }, { fetchError: "offline" }), "fetchFailed");
});

test("a next step runs for its own repository only", () => {
  const calls = [];
  const actions = Object.fromEntries(
    ["onOpen", "onFetch", "onPull", "onShow", "onCopyCommand"].map((name) => [
      name,
      (...values) => calls.push([name, ...values]),
    ]),
  );
  for (const values of [{ conflicts: 1 }, { lastFetch: null }, { behind: 1 }, { ahead: 1, behind: 1 }])
    runHealthAction("/work/shop", nextStep(health(values)).action, actions);
  assert.deepEqual(calls, [
    ["onOpen", "/work/shop"],
    ["onFetch", ["/work/shop"]],
    ["onPull", ["/work/shop"]],
    ["onShow", "/work/shop", { kind: "compare", base: "refs/heads/dev", compare: "refs/remotes/origin/dev" }],
  ]);
});
