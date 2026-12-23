import test from "node:test";
import assert from "node:assert/strict";
import { shortcutContext, shortcutGroups, visibleShortcuts } from "./shortcuts.ts";

const names = {
  "shortcuts.group.commit": "Commit",
  "shortcuts.group.files": "Files and diff",
  "shortcuts.stageAll": "Stage all files",
  "shortcuts.openPalette": "Open the command palette",
  "shortcuts.group.graph": "Grafico però",
};
const t = (key, values) => (key === "shortcuts.keys.commit" ? `${values.modifier} + Enter` : (names[key] ?? key));
const mac = shortcutGroups(t, { modifier: "⌘", control: "⌃", alt: "⌥", mac: true });
const windows = shortcutGroups(t, { modifier: "Ctrl", control: "Ctrl", alt: "Alt", mac: false });
const found = (groups, query, options = {}) =>
  visibleShortcuts(groups, { query, context: null, onlyContext: false, ...options }).flatMap((group) =>
    group.shortcuts.map((shortcut) => shortcut.description),
  );

test("shortcuts are found by name, group or keys, whatever the case, accents or modifier spelling", () => {
  assert.deepEqual(found(mac, "PALETTE"), ["Open the command palette"]);
  for (const query of ["cmd+p", "⌘P", "command + p", "⌘ p"])
    assert.deepEqual(found(mac, query), ["Open the command palette"], query);
  assert.deepEqual(found(windows, "ctrl+p"), ["Open the command palette"]);
  assert.deepEqual(found(windows, "⌘p"), []);
  assert.ok(found(mac, "option").includes("shortcuts.previousNextHunk"));
  assert.ok(found(mac, "escape").includes("shortcuts.closeDiff"));
  assert.equal(found(mac, "grafico pero").length, mac.find((group) => group.id === "graph").shortcuts.length);
  assert.deepEqual(found(mac, "nothing like this"), []);
});

test("only the keys of the platform in use are listed", () => {
  const keys = (groups) => groups.flatMap((group) => group.shortcuts.map((shortcut) => shortcut.keys)).join(" ");
  assert.doesNotMatch(keys(windows), /[⌘⌃⌥]/);
  assert.match(keys(mac), /⌘ \+ P/);
});

test("the panel that was in use comes first, and the current context leaves out the other panels", () => {
  const ids = (options) =>
    visibleShortcuts(mac, { query: "", context: "files", onlyContext: false, ...options }).map(({ id }) => id);
  assert.deepEqual(ids(), ["files", "general", "navigation", "graph", "commit", "review"]);
  assert.deepEqual(ids({ onlyContext: true }), ["files", "general", "navigation"]);
  assert.deepEqual(ids({ context: null, onlyContext: true }), ["general", "navigation"]);
  assert.deepEqual(
    ids({ context: null }),
    mac.map(({ id }) => id),
  );
});

test("the panel is recognised from the focused element, the innermost one winning", () => {
  const element = (...parents) => ({
    closest: (selector) => (parents.some((name) => selector.split(", ").includes(name)) ? {} : null),
  });
  assert.equal(shortcutContext(element(".commit-form", ".changes-panel")), "commit");
  assert.equal(shortcutContext(element(".history-panel")), "graph");
  assert.equal(shortcutContext(element(".diff-panel")), "files");
  assert.equal(shortcutContext(element(".navigation-rail")), null);
  assert.equal(shortcutContext(null), null);
});
