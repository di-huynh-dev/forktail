import { test } from "node:test";
import assert from "node:assert/strict";
import { workspaceSections } from "./workspace-sections.ts";

const names = (sections) =>
  sections.map(({ name, repositories }) => [name, repositories.map((repository) => repository.path)]);

test("groups keep their saved order and open repositories without a group follow", () => {
  const sections = workspaceSections(
    [
      { id: "shop", name: "shop", paths: ["/w/cart", "/w/catalog"] },
      { id: "pay", name: "payments", paths: ["/w/ledger"] },
    ],
    ["/w/notes", "/w/catalog"],
    () => "x",
  );
  assert.deepEqual(names(sections), [
    ["shop", ["/w/cart", "/w/catalog"]],
    ["payments", ["/w/ledger"]],
    [null, ["/w/notes"]],
  ]);
});

test("a repository of two groups is listed once, and a group that adds nothing new has no heading", () => {
  const sections = workspaceSections(
    [
      { id: "a", name: "a", paths: ["/w/one", "/w/two"] },
      { id: "b", name: "b", paths: ["/w/two", "/w/three"] },
      { id: "c", name: "c", paths: ["/w/one"] },
    ],
    ["/w/one"],
    () => "x",
  );
  assert.deepEqual(names(sections), [
    ["a", ["/w/one", "/w/two"]],
    ["b", ["/w/three"]],
  ]);
});

test("without groups and open repositories there is nothing to list", () => {
  assert.deepEqual(
    workspaceSections([], [], () => "x"),
    [],
  );
});
