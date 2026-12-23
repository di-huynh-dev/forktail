import { test } from "node:test";
import assert from "node:assert/strict";
import { removeRepoPath, replaceRepoPath, restoreRepoPath } from "./repo-groups.ts";

const state = {
  activeId: "a",
  groups: [
    { id: "a", name: "a", paths: ["/w/one", "/w/two"], lastPath: "/w/one" },
    { id: "b", name: "b", paths: ["/w/one"] },
  ],
};

test("removing a repository takes it out of every group and drops the groups it leaves empty", () => {
  assert.deepEqual(removeRepoPath(state, "/w/one"), {
    activeId: "a",
    groups: [{ id: "a", name: "a", paths: ["/w/two"] }],
  });
  assert.deepEqual(removeRepoPath({ ...state, activeId: "b" }, "/w/one").activeId, null);
  assert.equal(removeRepoPath(state, "/w/other"), state);
});

test("a repository that moved keeps its place in every group", () => {
  assert.deepEqual(replaceRepoPath(state, "/w/one", "/new/one"), {
    activeId: "a",
    groups: [
      { id: "a", name: "a", paths: ["/new/one", "/w/two"], lastPath: "/new/one" },
      { id: "b", name: "b", paths: ["/new/one"] },
    ],
  });
  assert.deepEqual(replaceRepoPath(state, "/w/one", "/w/two").groups[0].paths, ["/w/two"]);
});

test("undoing two removals in any order brings both back and keeps what changed meanwhile", () => {
  const start = { activeId: "x", groups: [{ id: "x", name: "x", paths: ["/a", "/b"] }] };
  const withoutA = removeRepoPath(start, "/a");
  const empty = removeRepoPath(withoutA, "/b");
  const paths = (state) => state.groups.map((group) => [group.id, group.paths]);
  assert.deepEqual(paths(restoreRepoPath(restoreRepoPath(empty, start, "/a"), withoutA, "/b")), [["x", ["/a", "/b"]]]);
  assert.deepEqual(paths(restoreRepoPath(restoreRepoPath(empty, withoutA, "/b"), start, "/a")), [["x", ["/a", "/b"]]]);
  const added = { ...withoutA, groups: [...withoutA.groups, { id: "y", name: "y", paths: ["/c"] }] };
  assert.deepEqual(paths(restoreRepoPath(added, start, "/a")), [
    ["x", ["/a", "/b"]],
    ["y", ["/c"]],
  ]);
  assert.deepEqual(restoreRepoPath(start, start, "/a"), start);
});
