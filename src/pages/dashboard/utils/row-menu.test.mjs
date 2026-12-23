import { after, test } from "node:test";
import assert from "node:assert/strict";
import { createTestServer } from "../../../test/vite-server.mjs";

const server = await createTestServer();
after(() => server.close());
const { rowMenuItems } = await server.ssrLoadModule("/src/pages/dashboard/utils/row-menu.ts");
const { translate } = await server.ssrLoadModule("/src/core/i18n/i18n.tsx");

const t = (key, values) => translate("en", key, values);
const editors = [
  { id: "code", name: "VS Code", command: "code", found: true },
  { id: "cursor", name: "Cursor", command: "cursor", found: false },
];
const called = [];
const actions = Object.fromEntries(
  ["onOpen", "onEditor", "onTerminal", "onFetch", "onCopyPath", "onLocate", "onRemove", "onRetry"].map((name) => [
    name,
    (...args) => called.push([name, ...args]),
  ]),
);
const items = (status, values = {}) =>
  rowMenuItems({ path: "/w/shop", name: "shop", fetching: false, status, ...values }, editors, actions, t);
const texts = (entries) => entries.filter(({ text }) => text).map(({ text }) => text);

test("the menu holds every action, and says why Cursor cannot be used", () => {
  const menu = items({ problem: null, bare: false });
  assert.deepEqual(texts(menu), [
    "Open",
    "Open in VS Code",
    "Open in Cursor (not found)",
    "Open in Terminal",
    "Fetch",
    "Copy path",
    "Remove from Workspace",
  ]);
  assert.equal(menu.find(({ id }) => id === "editor-cursor").enabled, false);
  menu.find(({ id }) => id === "fetch").action();
  menu.find(({ id }) => id === "editor-code").action();
  assert.deepEqual(called, [
    ["onFetch", ["/w/shop"]],
    ["onEditor", "/w/shop", editors[0]],
  ]);
});

test("a repository being fetched, or without a working folder, cannot be fetched from here", () => {
  const fetch = (entries) => entries.find(({ id }) => id === "fetch").enabled;
  assert.equal(fetch(items({ problem: null, bare: true })), false);
  assert.equal(fetch(items({ problem: null, bare: false }, { fetching: true })), false);
  assert.equal(fetch(items(null)), true);
});

test("a repository that is gone can only be located, copied or removed", () => {
  assert.deepEqual(texts(items({ problem: "missing" })), ["Locate…", "Copy path", "Remove from Workspace"]);
  assert.deepEqual(texts(items({ problem: "notRepository" })), ["Copy path", "Remove from Workspace"]);
});
