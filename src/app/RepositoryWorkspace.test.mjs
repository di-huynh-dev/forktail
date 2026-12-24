import { after, test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createTestServer } from "../test/vite-server.mjs";

const saved = new Map();
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: { getItem: (key) => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value) },
});

const server = await createTestServer();
after(() => server.close());
const { default: RepositoryWorkspace } = await server.ssrLoadModule("/src/app/RepositoryWorkspace.tsx");
const { I18nProvider } = await server.ssrLoadModule("/src/core/i18n/i18n.tsx");
const { updateGitHubPreferences } = await server.ssrLoadModule("/src/core/github/github-preferences.ts");
const { updateGitLabPreferences } = await server.ssrLoadModule("/src/core/gitlab/gitlab-preferences.ts");

const connect = (update, instances) =>
  update((value) => ({
    ...value,
    connections: instances.map((instance) => ({ instance, name: "Me", username: "me" })),
  }));
const requestsButtons = (language) => {
  const html = renderToStaticMarkup(
    createElement(
      I18nProvider,
      { initialLanguage: language },
      createElement(RepositoryWorkspace, {
        editorPreferences: { fontSize: 12, wordWrap: false },
        repositoryPath: "/work/shop",
        repositoryName: "shop",
        initialBranch: "main",
        gitDir: "/work/shop/.git",
        bare: false,
        refreshRevision: 0,
        onRefresh() {},
        onOpen() {},
      }),
    ),
  );
  const rail = /<nav[^>]*navigation-rail[^]*?<\/nav>/.exec(html)[0];
  const row = /<button[^>]*class="sidebar-row"[^>]*>(?:(?!<\/button>)[^])*git-pull-request[^]*?<\/button>/.exec(html);
  return { rail, row: (row?.[0] ?? html).replace(/<[^>]+>/g, "") };
};

test("the requests button is named after the servers that are connected", () => {
  connect(updateGitLabPreferences, ["https://gitlab.example/"]);
  assert.match(requestsButtons("en").rail, /title="Merge requests"/);
  connect(updateGitHubPreferences, ["https://github.com/"]);
  assert.match(requestsButtons("en").rail, /title="Merge and pull requests"/);
  connect(updateGitLabPreferences, []);
  assert.match(requestsButtons("en").rail, /title="Pull requests"/);
  assert.match(requestsButtons("en").row, /^Pull requests$/);
  assert.match(requestsButtons("vi").rail, /title="Pull request"/);
});
