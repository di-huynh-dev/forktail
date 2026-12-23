import { test } from "node:test";
import assert from "node:assert/strict";
import { readViewed, stepFile, toggleViewed, viewedKey } from "./viewed.ts";

const key = viewedKey({ instance: "https://gitlab.example" }, "acme/shop", 7);

test("a viewed mark belongs to one merge request and one version of it", () => {
  const saved = toggleViewed(null, key, "aaa", "src/a.ts");
  assert.deepEqual(readViewed(saved, key, "aaa"), ["src/a.ts"]);
  assert.deepEqual(readViewed(saved, key, "bbb"), []);
  assert.deepEqual(readViewed(saved, viewedKey({ instance: "https://gitlab.example" }, "acme/shop", 8), "aaa"), []);
  assert.deepEqual(readViewed(saved, viewedKey({ instance: "https://other.example" }, "acme/shop", 7), "aaa"), []);
});

test("marking again takes the mark away, and a new version starts from nothing", () => {
  const two = toggleViewed(toggleViewed(null, key, "aaa", "a"), key, "aaa", "b");
  assert.deepEqual(readViewed(two, key, "aaa"), ["a", "b"]);
  assert.deepEqual(readViewed(toggleViewed(two, key, "aaa", "a"), key, "aaa"), ["b"]);
  assert.deepEqual(readViewed(toggleViewed(two, key, "bbb", "c"), key, "bbb"), ["c"]);
  assert.equal(toggleViewed(toggleViewed(null, key, "aaa", "a"), key, "aaa", "a"), "{}");
});

test("only the latest merge requests are kept, and damaged storage is ignored", () => {
  let saved = null;
  for (let iid = 0; iid < 130; iid++) saved = toggleViewed(saved, `p!${iid}`, "aaa", "a");
  assert.equal(Object.keys(JSON.parse(saved)).length, 100);
  assert.deepEqual(readViewed(saved, "p!129", "aaa"), ["a"]);
  assert.deepEqual(readViewed(saved, "p!0", "aaa"), []);
  for (const raw of ["{", "[]", "null", '{"p":{"head":1}}', '{"p":null}']) {
    assert.deepEqual(readViewed(raw, "p", "aaa"), []);
    assert.deepEqual(readViewed(toggleViewed(raw, "p", "aaa", "a"), "p", "aaa"), ["a"]);
  }
});

test("moving between files stops at both ends", () => {
  const files = [{ path: "a" }, { path: "b" }];
  assert.equal(stepFile(files, "a", 1).path, "b");
  assert.equal(stepFile(files, "b", 1), null);
  assert.equal(stepFile(files, "a", -1), null);
});
