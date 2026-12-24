import { test } from "node:test";
import assert from "node:assert/strict";
import { parsePatch } from "../../../core/diff/diff.ts";
import { commentsByFile, isOpen, lineKeys, linePosition, placeDiscussions, visibleDiscussions } from "./discussions.ts";

const head = "a".repeat(40);
const note = (id, values = {}) => ({
  id,
  body: "Why?",
  system: false,
  resolvable: true,
  resolved: false,
  position: null,
  ...values,
});
const at = (values) => ({
  position_type: "text",
  head_sha: head,
  old_path: "a.ts",
  new_path: "a.ts",
  old_line: null,
  new_line: null,
  ...values,
});
const thread = (id, position, values = {}) => ({ id, notes: [note(1, { position, ...values })] });
const file = { path: "a.ts", originalPath: null };
const hunks = parsePatch("@@ -1,4 +1,4 @@\n same\n-old\n+new\n tail\n last\n");

test("messages written by GitLab itself are not shown as comments", () => {
  const discussions = [
    { id: "system", notes: [note(1, { system: true })] },
    { id: "mixed", notes: [note(2), note(3, { system: true })] },
  ];
  const visible = visibleDiscussions(discussions);
  assert.deepEqual(
    visible.map(({ id, notes }) => [id, notes.length]),
    [["mixed", 1]],
  );
});

test("a discussion stays open until every comment that can be resolved is resolved", () => {
  assert.equal(isOpen({ id: "1", notes: [note(1, { resolved: true }), note(2)] }), true);
  assert.equal(isOpen({ id: "2", notes: [note(1, { resolved: true })] }), false);
  assert.equal(isOpen({ id: "3", notes: [note(1, { resolvable: false })] }), false);
});

test("comments land on the added, removed or unchanged line they were written on", () => {
  const added = thread("added", at({ new_line: 2 }));
  const removed = thread("removed", at({ old_line: 2 }));
  const context = thread("context", at({ old_line: 3, new_line: 3 }));
  const placed = placeDiscussions([added, removed, context], head, file, hunks);
  assert.deepEqual(
    [...placed.lines].map(([key, items]) => [key, items.map((item) => item.id)]),
    [
      ["new:2", ["added"]],
      ["old:2", ["removed"]],
      ["new:3", ["context"]],
    ],
  );
  assert.deepEqual(placed.elsewhere, []);
  const oldSide = placeDiscussions([thread("left", at({ old_line: 3 }))], head, file, hunks);
  assert.deepEqual([...oldSide.lines.keys()], ["new:3"]);
  const [same, old, fresh] = hunks[0].lines;
  assert.deepEqual([lineKeys(same), lineKeys(old), lineKeys(fresh)], [["new:1"], ["old:2"], ["new:2"]]);
});

test("comments on another version, outside the shown lines or on the whole file stay visible above the code", () => {
  const discussions = [
    thread("outdated", at({ new_line: 2, head_sha: "b".repeat(40) })),
    thread("far", at({ new_line: 90, old_line: 90 })),
    thread("image", at({ position_type: "image" })),
    thread("other file", at({ new_path: "b.ts", new_line: 2 })),
    thread("general", null),
  ];
  const placed = placeDiscussions(discussions, head, file, hunks);
  assert.equal(placed.lines.size, 0);
  assert.deepEqual(
    placed.elsewhere.map(({ id }) => id),
    ["outdated", "far", "image"],
  );
});

test("a comment on a renamed file follows its new name", () => {
  const renamed = { path: "new.ts", originalPath: "a.ts" };
  const placed = placeDiscussions([thread("1", at({ new_path: "new.ts", new_line: 2 }))], head, renamed, hunks);
  assert.equal(placed.lines.get("new:2").length, 1);
});

test("the file list counts the discussions of each file", () => {
  const counts = commentsByFile([
    thread("1", at({ new_line: 2 })),
    thread("2", at({ new_line: 3 })),
    thread("3", at({ new_path: null, old_path: "gone.ts", old_line: 1 })),
    thread("4", null),
  ]);
  assert.deepEqual(
    [...counts],
    [
      ["a.ts", 2],
      ["gone.ts", 1],
    ],
  );
});

test("a new comment names both sides of an unchanged line and one side of a changed line", () => {
  const refs = { base_sha: "b", start_sha: "s", head_sha: "h" };
  const renamed = { path: "a.ts", originalPath: "old.ts" };
  const [same, removed, added] = hunks[0].lines.map((line) => linePosition(line, refs, renamed));
  assert.deepEqual(same, { ...refs, old_path: "old.ts", new_path: "a.ts", old_line: 1, new_line: 1 });
  assert.deepEqual([removed.old_line, removed.new_line], [2, null]);
  assert.deepEqual([added.old_line, added.new_line], [null, 2]);
  assert.equal(linePosition(added, refs, file).old_path, "a.ts");
});
