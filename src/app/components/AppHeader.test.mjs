import assert from "node:assert/strict";
import test, { after, before } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createTestServer } from "../../test/vite-server.mjs";

let server, AppHeader, I18nProvider;
before(async () => {
  server = await createTestServer();
  ({ AppHeader } = await server.ssrLoadModule("/src/app/components/AppHeader.tsx"));
  ({ I18nProvider } = await server.ssrLoadModule("/src/core/i18n/i18n.tsx"));
});
after(() => server.close());

const repository = { name: "api", path: "/a/api", gitDir: "/a/api/.git", branch: "main", head: "a", bare: false };
const nothing = () => {};
const header = (home, open = true, mergeRequests = null) =>
  renderToStaticMarkup(
    createElement(
      I18nProvider,
      { initialLanguage: "en" },
      createElement(AppHeader, {
        session: { tabs: open ? [{ repository, revision: 0 }] : [], activePath: open ? repository.path : null },
        groups: { groups: [], activeId: null },
        busy: false,
        switchGroup: nothing,
        activate: nothing,
        setGroupDialog: nothing,
        openEnvironments: null,
        tabs: open ? [{ repository, revision: 0 }] : [],
        tabStatus: {},
        home,
        onWorkspace: nothing,
        mergeRequests,
        busyPaths: new Set(),
        closeTab: nothing,
        fetchRepositories: nothing,
        panelPreferences: { singleRowHeader: true, groupWorktreeTabs: true },
        setPanelPreferences: nothing,
        activeClone: null,
        openMode: "open",
        setOpenMode: nothing,
        setShowOpen: nothing,
        repository: open ? repository : null,
        desktop: false,
        appUpdate: { phase: "idle" },
        runUpdateDownload: nothing,
        openSettings: nothing,
      }),
    ),
  );
const workspaceButton = (html) => /<button[^>]*workspace-home[^>]*>/.exec(html)?.[0] ?? "";

test("the Workspace button comes first and shows when its page is open", () => {
  const html = header("workspace");
  assert.match(workspaceButton(html), /aria-pressed="true"/);
  assert.match(workspaceButton(html), /aria-label="Workspace"/);
  assert.match(workspaceButton(html), /title="[^"]*H\)?"/);
  assert.equal(html.indexOf("<button"), html.indexOf(workspaceButton(html)));
  assert.match(workspaceButton(header(null)), /aria-pressed="false"/);
  assert.match(workspaceButton(header("start", false)), /aria-pressed="false"/);
});

test("on the Workspace the plus still opens a repository and no tab looks chosen", () => {
  const html = header("workspace");
  assert.match(html, /aria-label="Open repository"/);
  assert.doesNotMatch(html, /aria-selected="true"/);
  assert.match(header("start"), /aria-label="Return to repository"/);
  assert.match(header(null), /aria-selected="true"/);
});

test("the review button counts what waits and is left out without an account", () => {
  const button = (waiting, wording = "gitlab") => header(null, true, { waiting, wording, onOpen: nothing });
  assert.doesNotMatch(header(null), /merge-requests-button/);
  assert.match(button(2), /aria-label="2 merge requests waiting for you"/);
  assert.match(button(1), /aria-label="1 merge request waiting for you"/);
  assert.match(button(0), /aria-label="Merge requests" title="Merge requests"/);
  assert.match(button(2, "github"), /aria-label="2 pull requests waiting for you"/);
  assert.match(button(0, "github"), /aria-label="Pull requests"/);
  assert.match(button(1, "both"), /aria-label="1 request waiting for you"/);
  const open = header("reviews", true, { waiting: 0, wording: "gitlab", onOpen: nothing });
  assert.match(open, /merge-requests-button"[^>]*aria-pressed="true"/);
  assert.match(workspaceButton(open), /aria-pressed="false"/);
  assert.doesNotMatch(open, /aria-selected="true"/);
});
