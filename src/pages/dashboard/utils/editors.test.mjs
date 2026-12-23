import { test } from "node:test";
import assert from "node:assert/strict";
import { workspaceEditors } from "./editors.ts";

const brief = (editors) => editors.map(({ name, command, found }) => [name, command, found]);

test("VS Code and Cursor are always offered, and say whether they were found", () => {
  assert.deepEqual(brief(workspaceEditors(["code"], "code")), [
    ["VS Code", "code", true],
    ["Cursor", "cursor", false],
  ]);
});

test("the options of the configured editor are kept", () => {
  assert.deepEqual(brief(workspaceEditors(["code", "cursor"], "cursor -n")), [
    ["VS Code", "code", true],
    ["Cursor", "cursor -n", true],
  ]);
});

test("another configured editor comes first, under its own name", () => {
  assert.deepEqual(brief(workspaceEditors(["code"], "zed --wait"))[0], ["zed", "zed --wait", true]);
  assert.deepEqual(brief(workspaceEditors([], "/usr/local/bin/subl"))[0], ["subl", "/usr/local/bin/subl", true]);
  assert.equal(workspaceEditors([], "C:\\Tools\\Notepad++.exe")[0].name, "Notepad++");
});
