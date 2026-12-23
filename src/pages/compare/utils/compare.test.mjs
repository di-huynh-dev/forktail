import test from "node:test";
import assert from "node:assert/strict";
import { branchChoices, compareRange, comparisonNote, defaultCompare, hasMoved, shortRef } from "./compare.ts";

const refs = [
  { kind: "local", name: "dev", target: "d1", current: true, upstream: "origin/dev" },
  { kind: "local", name: "feature/x", target: "f1" },
  { kind: "remote", name: "origin/dev", target: "d2" },
  { kind: "remote", name: "origin/HEAD", target: "d2" },
  { kind: "tag", name: "v1", target: "t1" },
  { kind: "head", name: "HEAD", target: "d1" },
];
const found = (values = {}) => ({
  base: "d1",
  compare: "f1",
  mergeBase: "m1",
  shallow: false,
  identical: false,
  baseOnly: 1,
  compareOnly: 2,
  ...values,
});

test("local and remote branches of the same name stay apart, and only branches can be chosen", () => {
  assert.deepEqual(branchChoices(refs), ["refs/heads/dev", "refs/heads/feature/x", "refs/remotes/origin/dev"]);
  assert.deepEqual(["refs/heads/feature/x", "refs/remotes/origin/dev", "HEAD"].map(shortRef), [
    "feature/x",
    "origin/dev",
    "HEAD",
  ]);
  assert.equal(defaultCompare(refs, "refs/heads/dev"), "refs/remotes/origin/dev");
  assert.equal(defaultCompare(refs, "refs/heads/feature/x"), "");
});

test("introduced starts at the common commit, tip to tip at the base, and both end at the compared branch", () => {
  assert.deepEqual(compareRange(found(), "introduced"), { from: "m1", to: "f1" });
  assert.deepEqual(compareRange(found(), "tips"), { from: "d1", to: "f1" });
  assert.equal(compareRange(found({ mergeBase: null }), "introduced"), null);
  assert.deepEqual(compareRange(found({ mergeBase: null }), "tips"), { from: "d1", to: "f1" });
});

test("what is shown is old once either branch moved or is gone", () => {
  const start = { base: "refs/heads/dev", compare: "refs/heads/feature/x" };
  assert.equal(hasMoved(found(), start, refs), false);
  assert.equal(hasMoved(found({ base: "d0" }), start, refs), true);
  assert.equal(hasMoved(found({ compare: "f0" }), start, refs), true);
  assert.equal(hasMoved(found(), start, refs.slice(0, 1)), true);
  assert.equal(hasMoved(found(), { ...start, base: "HEAD" }, refs), false);
});

test("commits that stay listed after a squash merge are explained", () => {
  assert.equal(comparisonNote(found({ identical: true })), "squashed");
  assert.equal(comparisonNote(found({ identical: true, compareOnly: 0 })), "identical");
  assert.equal(comparisonNote(found({ mergeBase: null })), "unrelated");
  assert.equal(comparisonNote(found({ mergeBase: null, shallow: true })), "shallow");
  assert.equal(comparisonNote(found({ shallow: true })), "incomplete");
  assert.equal(comparisonNote(found()), null);
});
