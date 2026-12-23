import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createTestServer } from "../../../test/vite-server.mjs";

test("each link problem offers the ways out that can work, and only those", async (t) => {
  const server = await createTestServer();
  t.after(() => server.close());
  const { LinkProblemDialog } = await server.ssrLoadModule("/src/core/components/feedback/LinkProblem.tsx");
  const { I18nProvider } = await server.ssrLoadModule("/src/core/i18n/i18n.tsx");
  const instance = "https://git.acme.test/";
  const shown = (problem, provider = "gitlab", fix) => {
    const html = renderToStaticMarkup(
      createElement(
        I18nProvider,
        { initialLanguage: "en" },
        createElement(LinkProblemDialog, {
          problem: { url: null, project: null, ...problem, link: { provider, instance, url: null, fix } },
          onSettings() {},
          onClose() {},
        }),
      ),
    );
    return {
      html,
      buttons: [...html.matchAll(/<button[^>]*>(.*?)<\/button>/g)].map(([, text]) => text.replace(/<[^>]+>/g, "")),
    };
  };
  const url = `${instance}acme/shop/-/merge_requests/4`;
  const browser = shown({ kind: "browser", url, project: `${instance}acme/shop` });
  assert.deepEqual(browser.buttons, ["Close", "Copy link", "Retry"]);
  assert.match(browser.html, /acme\/shop\/-\/merge_requests\/4/);
  assert.deepEqual(shown({ kind: "missing", project: `${instance}acme/shop` }).buttons, ["Close", "Open project"]);
  const untrusted = shown({ kind: "untrusted", project: `${instance}acme/shop` });
  assert.deepEqual(untrusted.buttons, ["Close", "GitLab settings", "Open project"]);
  assert.match(untrusted.html, /not on git\.acme\.test/);
  assert.deepEqual(shown({ kind: "instance" }).buttons, ["Close", "Connect GitLab"]);
  assert.deepEqual(shown({ kind: "project" }, "web", { label: "Edit origin…", run() {} }).buttons, [
    "Close",
    "Edit origin…",
  ]);
});
