import { test } from "node:test";
import assert from "node:assert/strict";
import { afterRestore, leftReviews, openingHome, toggledHome, workspaceShortcut } from "./home.ts";

test("the workspace opens first once there are several repositories to compare", () => {
  assert.equal(openingHome("workspace", ["/w/a", "/w/b"]), "workspace");
  assert.equal(openingHome("workspace", ["/w/a", "/w/a"]), "start");
  assert.equal(openingHome("workspace", []), "start");
});

test("who prefers the last repository gets it", () => {
  assert.equal(openingHome("repository", ["/w/a", "/w/b"]), "start");
});

test("restoring the tabs never leaves the workspace", () => {
  assert.equal(afterRestore("workspace", 3), "workspace");
  assert.equal(afterRestore("start", 3), null);
  assert.equal(afterRestore("start", 0), "start");
  assert.equal(afterRestore(null, 0), "start");
});

test("the Workspace shortcut is Command Shift H on a Mac and Ctrl Shift H elsewhere", () => {
  const press = (keys) => ({ metaKey: false, ctrlKey: false, altKey: false, shiftKey: true, key: "H", ...keys });
  assert.equal(workspaceShortcut(press({ metaKey: true }), true), true);
  assert.equal(workspaceShortcut(press({ ctrlKey: true }), false), true);
  assert.equal(workspaceShortcut(press({ ctrlKey: true }), true), false);
  assert.equal(workspaceShortcut(press({ metaKey: true }), false), false);
  assert.equal(workspaceShortcut(press({ metaKey: true, shiftKey: false }), true), false);
  assert.equal(workspaceShortcut(press({ metaKey: true, altKey: true }), true), false);
  assert.equal(workspaceShortcut(press({ metaKey: true, key: "g" }), true), false);
});

test("the Workspace button opens it, and leaves it only for an open repository", () => {
  assert.equal(toggledHome(null, true), "workspace");
  assert.equal(toggledHome("start", false), "workspace");
  assert.equal(toggledHome("workspace", true), null);
  assert.equal(toggledHome("workspace", false), "workspace");
});

test("leaving the merge requests goes back to where they were opened from", () => {
  assert.equal(leftReviews(null, true), null);
  assert.equal(leftReviews("workspace", true), "workspace");
  assert.equal(leftReviews("start", false), "start");
  assert.equal(leftReviews(null, false), "workspace");
  assert.equal(toggledHome("reviews", true), "workspace");
  assert.equal(afterRestore("reviews", 2), "reviews");
});
