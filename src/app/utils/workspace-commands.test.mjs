import assert from "node:assert/strict";
import test from "node:test";
import { workspaceCommands } from "./workspace-commands.ts";

const t = (key, values) => (values ? `${key} ${Object.values(values).join(" ")}` : key);
const build = (change = {}) => {
  const calls = [];
  const commands = workspaceCommands({
    t,
    shown: false,
    repositories: [
      { path: "/a/api", name: "api" },
      { path: "/a/web", name: "web" },
    ],
    editors: [
      { id: "code", name: "VS Code", command: "code", found: true },
      { id: "cursor", name: "Cursor", command: "cursor", found: false },
    ],
    onShow: () => calls.push("show"),
    onRequest: (action) => calls.push(action),
    onEditor: (path, editor) => calls.push(`${editor.id} ${path}`),
    onTerminal: (path) => calls.push(`terminal ${path}`),
    ...change,
  });
  return { calls, commands, find: (id) => commands.find((command) => command.id === id) };
};

test("the palette opens the Workspace, each of its filters, Fetch and Pull", () => {
  const { calls, commands, find } = build();
  for (const id of ["workspace", "workspace-attention", "workspace-behind", "workspace-fetch", "workspace-pull"])
    find(id).run();
  assert.deepEqual(calls, ["show", "attention", "behind", "fetch", "pull"]);
  for (const id of ["workspace-uncommitted", "workspace-pipelines", "workspace-review"]) assert(find(id), id);
  assert(!find("workspace-all"));
  assert.equal(new Set(commands.map(({ id }) => id)).size, commands.length);
});

test("the Workspace does not offer to open itself", () => {
  assert.equal(build({ shown: true }).find("workspace"), undefined);
});

test("a project is chosen from a list before an editor or the terminal opens", () => {
  const { calls, find } = build();
  const items = find("workspace-editor-code").items();
  assert.deepEqual(
    items.map(({ label, search }) => [label, search]),
    [
      ["api", "/a/api"],
      ["web", "/a/web"],
    ],
  );
  items[1].run();
  find("workspace-terminal").items()[0].run();
  assert.deepEqual(calls, ["code /a/web", "terminal /a/api"]);
});

test("an editor that is not installed says so, and nothing runs without projects", () => {
  const cursor = build().find("workspace-editor-cursor");
  assert.equal(cursor.disabled, true);
  assert.equal(cursor.disabledReason, "dashboard.openInMissing Cursor");
  const empty = build({ repositories: [] });
  for (const id of ["workspace-fetch", "workspace-pull", "workspace-terminal", "workspace-review"]) {
    assert.equal(empty.find(id).disabled, true, id);
    assert.equal(empty.find(id).disabledReason, "dashboard.none", id);
  }
  assert(!empty.find("workspace").disabled);
});
