import test from "node:test";
import assert from "node:assert/strict";
import { fuzzyMatch } from "./fuzzy.ts";

test("fuzzy matching finds letters in order and marks them", () => {
  assert.deepEqual(fuzzyMatch("Save all in a stash", "stsh").marks, [0, 15, 17, 18]);
  assert.equal(fuzzyMatch("Push", "hsup"), null);
  assert.deepEqual(fuzzyMatch("Pull", ""), { score: 0, marks: [] });
});

test("fuzzy matching prefers word starts and consecutive letters", () => {
  assert(fuzzyMatch("feature/login", "login").score > fuzzyMatch("fix/long-index", "login").score);
  assert(fuzzyMatch("Create branch", "cb").score > fuzzyMatch("Scan bundle", "cb").score);
});
