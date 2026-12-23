import { test } from "node:test";
import assert from "node:assert/strict";
import { removeRepoPath, replaceRepoPath } from "./repo-groups.ts";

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
