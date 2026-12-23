import { test } from "node:test";
import assert from "node:assert/strict";
import { enterSandbox } from "./sandbox.ts";

test("the sandbox opens its own tabs and group and saves nothing", () => {
  const saved = new Map([
    ["forktail.zoom", "120"],
    ["forktail.repoGroups", '{"groups":[{"id":"real","name":"real","paths":["/work/real"]}],"activeId":"real"}'],
  ]);
  const real = {
    get length() {
      return saved.size;
    },
    key: (index) => [...saved.keys()][index] ?? null,
    getItem: (key) => saved.get(key) ?? null,
    setItem: (key, value) => saved.set(key, value),
  };
  globalThis.localStorage = real;
  globalThis.window = {};
  try {
    enterSandbox(
      JSON.stringify({ tabs: ["/tmp/book", "/tmp/fork"], groups: [{ name: "acme", paths: ["/tmp/acme/a"] }] }),
    );
    const storage = globalThis.window.localStorage;
    assert.equal(storage.getItem("forktail.zoom"), "120");
    assert.deepEqual(JSON.parse(storage.getItem("forktail.repositorySession")), {
      paths: ["/tmp/book", "/tmp/fork"],
      activePath: "/tmp/book",
    });
    assert.deepEqual(JSON.parse(storage.getItem("forktail.repoGroups")), {
      groups: [{ id: "acme", name: "acme", paths: ["/tmp/acme/a"] }],
      activeId: null,
    });
    storage.setItem("forktail.zoom", "90");
    assert.equal(saved.get("forktail.zoom"), "120");
    assert.match(saved.get("forktail.repoGroups"), /real/);
  } finally {
    delete globalThis.localStorage;
    delete globalThis.window;
  }
});
