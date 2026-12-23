import test from "node:test";
import assert from "node:assert/strict";
import { matchesSearch, searchRanges } from "./settings-search.ts";

test("settings search needs every word and ignores case and accents", () => {
  assert(matchesSearch("graph", ["Compact graph", "Shorter rows"]));
  assert(matchesSearch("kich chu", ["Compact graph", "Kích thước chữ"]));
  assert(matchesSearch("  ZOOM  ", ["Zoom"]));
  assert(!matchesSearch("graph theme", ["Compact graph"]));
  assert(matchesSearch("", ["anything"]));
});

test("search ranges point at the original text and merge overlaps", () => {
  assert.deepEqual(searchRanges("Graph density", "grap"), [[0, 4]]);
  assert.deepEqual(searchRanges("Kích thước", "thuoc"), [[5, 10]]);
  assert.deepEqual(searchRanges("Tabs and actions on one row", "one row"), [
    [20, 23],
    [24, 27],
  ]);
  assert.deepEqual(searchRanges("aaaa", "aa a"), [[0, 4]]);
  assert.deepEqual(searchRanges("Theme", "zoom"), []);
});
