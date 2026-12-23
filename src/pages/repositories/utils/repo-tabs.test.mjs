import assert from "node:assert/strict";
import { test } from "node:test";
import { moveRepositoryTab } from "./repository-session.ts";

const repository = (path) => ({ name: path, path, gitDir: `${path}/.git`, branch: null, head: null, bare: false });
const state = (active, ...paths) => ({
  activePath: active,
  tabs: paths.map((path) => ({ repository: repository(path), revision: 0 })),
});
const paths = ({ tabs, activePath }) => [activePath, ...tabs.map((tab) => tab.repository.path)];

test("the tab of a moved folder follows it without changing the active tab", () => {
  assert.deepEqual(paths(moveRepositoryTab(state("/b", "/old", "/b"), "/old", repository("/new"))), [
    "/b",
    "/new",
    "/b",
  ]);
  assert.deepEqual(paths(moveRepositoryTab(state("/old", "/old"), "/old", repository("/new"))), ["/new", "/new"]);
});

test("a folder already open in its new place loses the old tab", () => {
  assert.deepEqual(paths(moveRepositoryTab(state("/old", "/old", "/new"), "/old", repository("/new"))), [
    "/new",
    "/new",
  ]);
  assert.deepEqual(paths(moveRepositoryTab(state("/b", "/b"), "/old", repository("/new"))), ["/b", "/b"]);
});
