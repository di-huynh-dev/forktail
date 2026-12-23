import assert from "node:assert/strict";
import test from "node:test";
import { moveEntry } from "./saved-projects.ts";

test("what was saved for a folder follows it to its new place", () => {
  assert.deepEqual(moveEntry({ "/old": 1, "/other": 2 }, "/old", "/new"), { "/other": 2, "/new": 1 });
});

test("what is already saved for the new place wins", () => {
  assert.deepEqual(moveEntry({ "/old": 1, "/new": 3 }, "/old", "/new"), { "/new": 3 });
});

test("a folder without saved values changes nothing", () => {
  const saved = { "/other": 2 };
  assert.equal(moveEntry(saved, "/old", "/new"), saved);
  assert.equal(moveEntry(saved, "toString", "/new"), saved);
  assert.equal(moveEntry(saved, "/other", "/other"), saved);
});
