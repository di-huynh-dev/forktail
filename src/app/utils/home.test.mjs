import { test } from "node:test";
import assert from "node:assert/strict";
import { afterRestore, openingHome } from "./home.ts";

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
