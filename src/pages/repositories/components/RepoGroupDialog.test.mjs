import assert from "node:assert/strict";
import test, { after, before } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createTestServer } from "../../../test/vite-server.mjs";

let server, GroupDialog, I18nProvider;
before(async () => {
  server = await createTestServer();
  ({ GroupDialog } = await server.ssrLoadModule("/src/pages/repositories/components/RepoGroupDialog.tsx"));
  ({ I18nProvider } = await server.ssrLoadModule("/src/core/i18n/i18n.tsx"));
});
after(() => server.close());

const shop = { id: "g1", name: "shop", paths: ["/a/api"] };
const dialog = (props) =>
  renderToStaticMarkup(
    createElement(
      I18nProvider,
      { initialLanguage: "en" },
      createElement(GroupDialog, { group: null, tabs: [], onSave() {}, onClose() {}, ...props }),
    ),
  );

test("adding projects starts from a folder and asks where they go", () => {
  const html = dialog({ adding: { groups: [shop], targetId: null } });
  assert.match(html, /<h2[^>]*>Add projects<\/h2>/);
  assert.match(html, /aria-pressed="true"[^>]*>From a folder/);
  assert.match(html, /<option value="" selected="">New group<\/option><option value="g1">shop<\/option>/);
  assert.match(html, /placeholder="e\.g\. shop"/);
});

test("projects added to an existing group need no name", () => {
  const html = dialog({ adding: { groups: [shop], targetId: "g1" } });
  assert.match(html, /<option value="g1" selected="">shop<\/option>/);
  assert.doesNotMatch(html, /placeholder="e\.g\. shop"/);
  assert.match(html, /type="submit"[^>]*>Add projects</);
});

test("without groups there is nothing to choose, and a new group looks as before", () => {
  assert.doesNotMatch(dialog({ adding: { groups: [], targetId: null } }), /<select/);
  const html = dialog({});
  assert.match(html, /<h2[^>]*>New group<\/h2>/);
  assert.match(html, /aria-pressed="true"[^>]*>From open tabs/);
  assert.doesNotMatch(html, /<select/);
});
