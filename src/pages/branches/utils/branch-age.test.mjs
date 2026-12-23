import test from "node:test";
import assert from "node:assert/strict";
import { branchAge, sortBranches } from "./branch-age.ts";

const now = Date.UTC(2026, 11, 23, 12);
const at = (hours) => now / 1000 - hours * 3600;

test("the age is that of the last commit, and an unknown or future time is never a negative number", () => {
  assert.equal(branchAge(at(3), "en", now).label, "3h");
  assert.equal(branchAge(at(0.5), "en", now).label, "30m");
  assert.equal(branchAge(at(47), "en", now).label, "2d");
  assert.equal(branchAge(at(24 * 40), "en", now).label, "Nov 13");
  assert.equal(branchAge(undefined, "en", now), null);
  assert.equal(branchAge(Number.NaN, "en", now), null);
  assert.equal(branchAge(at(-0.01), "en", now).label, "now");
  assert.doesNotMatch(branchAge(at(-72), "en", now).label, /in |-|ago/);
  assert.match(branchAge(at(3), "en", now).date, /2026/);
});

test("the newest commit comes first, then the name; the order without sorting stays as it was", () => {
  const refs = [
    { name: "b", committedAt: 5 },
    { name: "z" },
    { name: "a", committedAt: 5 },
    { name: "c", committedAt: 9 },
    { name: "y" },
  ];
  assert.deepEqual(
    sortBranches(refs, "recent").map(({ name }) => name),
    ["c", "a", "b", "y", "z"],
  );
  assert.equal(sortBranches(refs, "name"), refs);
});
