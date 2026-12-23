import { test } from "node:test";
import assert from "node:assert/strict";
import { defaultPanelPreferences, readPanelPreferences } from "./panel-preferences.ts";

test("the app opens on the Workspace unless the last repository was chosen", () => {
  assert.equal(defaultPanelPreferences.startView, "workspace");
  assert.equal(readPanelPreferences(null).startView, "workspace");
  assert.equal(readPanelPreferences('{"startView":"repository"}').startView, "repository");
  assert.equal(readPanelPreferences('{"startView":"elsewhere","compactGraph":true}').startView, "workspace");
  assert.equal(readPanelPreferences("{broken").startView, "workspace");
});

test("the other options keep their saved value", () => {
  assert.deepEqual(readPanelPreferences('{"compactGraph":true,"singleRowHeader":false}'), {
    ...defaultPanelPreferences,
    compactGraph: true,
    singleRowHeader: false,
  });
});
