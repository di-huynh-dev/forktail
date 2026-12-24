import { after, test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createTestServer } from "../../../test/vite-server.mjs";

const server = await createTestServer();
after(() => server.close());
const { I18nProvider } = await server.ssrLoadModule("/src/core/i18n/i18n.tsx");
const { HostScope } = await server.ssrLoadModule("/src/core/hosting/wording.tsx");
const { default: OpenByNumber } = await server.ssrLoadModule("/src/pages/merge-requests/components/OpenByNumber.tsx");

const project = (name) => ({
  path: `/work/${name}`,
  name,
  project: `acme/${name}`,
  url: `https://github.com/acme/${name}`,
});
const html = (projects, { language = "en", wording = "gitlab" } = {}) =>
  renderToStaticMarkup(
    createElement(
      I18nProvider,
      { initialLanguage: language },
      createElement(HostScope, { wording }, createElement(OpenByNumber, { projects, onOpen() {}, onClose() {} })),
    ),
  );

test("the only repository is chosen already, several wait for a choice", () => {
  assert.match(html([project("shop")]), /class="search-select-value">shop</);
  assert.match(html([project("shop"), project("pay")]), /class="search-select-placeholder">Choose a repository</);
});

test("Open says what is missing and stays reachable with the keyboard", () => {
  const markup = html([project("shop")]);
  assert.match(markup, /<button class="primary" aria-disabled="true" title="Enter a number/);
  assert.match(markup, /<input[^>]*aria-describedby="[^"]+"/);
  assert.doesNotMatch(markup, /role="alert"/);
});

test("both languages and all servers have their words", () => {
  for (const language of ["en", "vi"])
    for (const wording of ["github", "both"]) {
      const text = html([project("shop")], { language, wording }).replace(/<[^>]+>/g, " ");
      assert.doesNotMatch(text, /mergeRequests\.|merge request|gitlab/i);
    }
  assert.match(html([project("shop")], { language: "vi" }), /Mở theo số/);
});
