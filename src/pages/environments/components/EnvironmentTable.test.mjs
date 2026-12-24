import { after, test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createTestServer } from "../../../test/vite-server.mjs";

const server = await createTestServer();
after(() => server.close());

const status = (values = {}) => ({
  development: "dev",
  staging: "staging",
  production: "main",
  productionChoices: ["main"],
  pendingStaging: 0,
  pendingProduction: 0,
  missingInDevelopment: 0,
  lastFetch: null,
  ...values,
});
const row = (values = {}) => ({ status: null, loading: false, error: null, fetchError: null, ...values });
const shop = { path: "/work/shop", name: "shop" };
const panel = { path: "/work/panel", name: "panel" };

async function render(props, language = "en") {
  const { default: EnvironmentTable } = await server.ssrLoadModule(
    "/src/pages/environments/components/EnvironmentTable.tsx",
  );
  const { I18nProvider } = await server.ssrLoadModule("/src/core/i18n/i18n.tsx");
  return renderToStaticMarkup(
    createElement(
      I18nProvider,
      { initialLanguage: language },
      createElement(EnvironmentTable, {
        repositories: [shop],
        rows: {},
        detail: null,
        fetching: false,
        profiles: {},
        onSave() {},
        onToggle() {},
        onProduction() {},
        onRetry() {},
        ...props,
      }),
    ),
  );
}

test("a count is a button that names the repository, the amount and both branches", async () => {
  const html = await render({
    rows: { [shop.path]: row({ status: status({ pendingStaging: 21, pendingProduction: 1 }) }) },
  });
  assert.match(html, /<button[^>]*aria-expanded="false"[^>]*aria-label="shop: 21 commits in dev but not in staging"/);
  assert.match(html, /aria-label="shop: 1 commit in staging but not in main"/);
  assert.equal(html.match(/class="environment-count/g).length, 2);
  assert.match(html, /Never fetched/);
});

test("a failed fetch is named as such in the last column", async () => {
  const at = Math.floor(Date.now() / 1000) - 300;
  const show = async (failed) =>
    render({ rows: { [shop.path]: row({ status: status({ lastFetch: { at, failed } }) }) } });
  assert.match(await show(false), /<td class="environment-fetched">5 minutes ago<\/td>/);
  assert.match(await show(true), /<td class="environment-fetched">Failed 5 minutes ago<\/td>/);
});

test("branches that do not exist leave a dash with the reason, not a zero", async () => {
  const html = await render({
    rows: {
      [shop.path]: row({
        status: status({ staging: null, pendingStaging: null, pendingProduction: null, missingInDevelopment: 2 }),
      }),
    },
  });
  assert.equal(html.match(/No staging branch on the remote/g).length, 4);
  assert.match(html, /aria-label="shop: 2 commits in main but not in dev"/);
});

test("with main and master the row asks for the production branch and keeps the choice changeable", async () => {
  const open = await render({
    rows: {
      [shop.path]: row({
        status: status({
          production: null,
          productionChoices: ["main", "master"],
          pendingStaging: 3,
          pendingProduction: null,
          missingInDevelopment: null,
        }),
      }),
    },
  });
  assert.match(open, /Which branch is production\?/);
  assert.equal(open.match(/aria-pressed="false"/g).length, 2);
  assert.match(open, /3 commits in dev but not in staging/);
  const chosen = await render({
    rows: {
      [shop.path]: row({ status: status({ production: "master", productionChoices: ["main", "master"] }) }),
    },
  });
  assert.doesNotMatch(chosen, /Which branch is production\?/);
  assert.match(chosen, /aria-pressed="true"[^>]*>master</);
  assert.match(chosen, /aria-pressed="false"[^>]*>main</);
});

test("one unavailable repository shows its own error and leaves the others readable", async () => {
  const html = await render({
    repositories: [shop, panel],
    rows: {
      [shop.path]: row({ error: "Folder <missing>" }),
      [panel.path]: row({ status: status({ pendingStaging: 4 }) }),
    },
  });
  assert.match(html, /role="alert"[^>]*>.*Folder &lt;missing&gt;/s);
  assert.match(html, />Retry</);
  assert.match(html, /panel: 4 commits in dev but not in staging/);
});

test("a failed fetch keeps the last known numbers", async () => {
  const html = await render({
    rows: { [shop.path]: row({ status: status({ pendingStaging: 4 }), fetchError: "no route to host" }) },
  });
  assert.match(html, /shop: 4 commits in dev but not in staging/);
  assert.match(html, /Fetch failed/);
  assert.match(html, /no route to host/);
});

test("rows still loading show a placeholder instead of a number", async () => {
  const html = await render({ rows: {} });
  assert.match(html, /class="skeleton/);
  assert.doesNotMatch(html, /class="environment-count|>0</);
});

test("opening a count lists its commits below the row and says when the list is cut", async () => {
  const commit = { id: "a".repeat(40), subject: "fix: <b>total</b>", author: "Ada", timestamp: 1700000000 };
  const rows = { [shop.path]: row({ status: status({ pendingProduction: 807 }) }) };
  const detail = { path: shop.path, comparison: "pendingProduction", commits: [commit], error: null };
  const html = await render({ rows, detail });
  assert.match(html, /aria-expanded="true"/);
  assert.match(html, /aaaaaaa/);
  assert.match(html, /fix: &lt;b&gt;total&lt;\/b&gt;/);
  assert.match(html, /Ada/);
  assert.match(html, /Latest 1 of 807/);
  const complete = await render({
    rows: { [shop.path]: row({ status: status({ pendingProduction: 1 }) }) },
    detail,
  });
  assert.doesNotMatch(complete, /Latest/);
  const failed = await render({ rows, detail: { ...detail, commits: null, error: "bad object" } });
  assert.match(failed, /bad object/);
});

test("the table is translated and never shows a raw key", async () => {
  const html = await render(
    {
      repositories: [shop, panel],
      rows: { [shop.path]: row({ status: status({ pendingStaging: 2 }) }), [panel.path]: row({ error: "x" }) },
    },
    "vi",
  );
  assert.match(html, /shop: 2 commit có trong dev nhưng chưa có trong staging/);
  assert.doesNotMatch(html, /environments\./);
});

test("shallow history never advertises a partial count or a clean comparison", async () => {
  const html = await render({
    rows: { [shop.path]: row({ status: status({ shallow: true, pendingStaging: 5, remote: "upstream" }) }) },
  });
  assert.match(html, /Shallow clone/);
  assert.match(html, /upstream/);
  assert.doesNotMatch(html, /environment-count|>0<|>5</);
});
test("the profile can be repaired on an unavailable row and save failures are visible", async () => {
  const html = await render({ rows: { [shop.path]: row({ error: "Remote missing" }) }, saveError: shop.path });
  assert.match(html, /Project profile for shop/);
  assert.match(html, /Could not save the profile/);
});

test("a project names the merge requests that wait for staging or production", async () => {
  const html = await render({
    rows: { [shop.path]: row() },
    waiting: { [shop.path]: [{ iid: 11, title: "Release" }] },
  });
  assert.match(html, /<button[^>]*title="Release"[^>]*>MR !11 waiting</);
  assert.doesNotMatch(await render({ rows: { [shop.path]: row() } }), /waiting</);
});

const promotions = async (values, props = {}) => {
  const html = await render({
    rows: { [shop.path]: row({ status: status({ remote: "origin", ...values }) }) },
    onPromote() {},
    ...props,
  });
  return [...html.matchAll(/<button[^>]*class="environment-promote"[^>]*>([^<]*)</g)].map((match) => match[1]);
};

test("a project with many waiting requests shows a few and offers the rest", async () => {
  const requests = (count) => Array.from({ length: count }, (_, index) => ({ iid: index + 1, title: "Change" }));
  const shown = async (count) =>
    render({ rows: { [shop.path]: row({ status: status() }) }, waiting: { [shop.path]: requests(count) } });
  const many = await shown(12);
  assert.deepEqual(many.match(/MR !\d+ waiting/g), ["MR !1 waiting", "MR !2 waiting", "MR !3 waiting"]);
  assert.match(many, /<button[^>]*aria-label="shop: Show all 12"[^>]*>Show all 12</);
  assert.equal((await shown(4)).match(/MR !\d+ waiting/g).length, 4);
  assert.doesNotMatch(await shown(4), /Show all|autofocus/i);
});

test("a pair with waiting commits can be promoted, an equal pair or a hotfix cannot", async () => {
  assert.deepEqual(await promotions({ pendingStaging: 3, pendingProduction: 2, missingInDevelopment: 1 }), [
    "Promote",
    "Promote",
  ]);
  assert.deepEqual(await promotions({ missingInDevelopment: 1 }), []);
  assert.deepEqual(await promotions({ pendingStaging: null, staging: null }), []);
});

test("an open request of the pair replaces its promotion and is not listed twice", async () => {
  const waiting = {
    [shop.path]: [
      { iid: 11, title: "Release", source: "dev", target: "staging" },
      { iid: 12, title: "Hotfix", source: "hotfix/a", target: "main" },
    ],
  };
  const props = { waiting };
  assert.deepEqual(await promotions({ pendingStaging: 3, pendingProduction: 2 }, props), ["View MR !11", "Promote"]);
  const html = await render({
    rows: { [shop.path]: row({ status: status({ pendingStaging: 3 }) }) },
    onPromote() {},
    waiting,
  });
  assert.deepEqual(html.match(/MR !\d+ waiting/g), ["MR !12 waiting"]);
});

test("a repository on GitHub is promoted with a pull request, one on GitLab keeps its merge request", async () => {
  const rows = Object.fromEntries(
    [shop, panel].map(({ path }) => [path, row({ status: status({ pendingStaging: 3, pendingProduction: 2 }) })]),
  );
  const waiting = [
    { iid: 7, title: "Dev", source: "dev", target: "staging" },
    { iid: 8, title: "Hotfix", source: "hotfix", target: "main" },
  ];
  const html = await render({
    repositories: [shop, panel],
    rows,
    waiting: { [shop.path]: waiting, [panel.path]: waiting },
    onPromote() {},
    hostOf: (path) => (path === shop.path ? "github" : "gitlab"),
  });
  const [onGitHub, onGitLab] = html.split("<tr>").slice(-2);
  assert.match(onGitHub, />PR #8 waiting</);
  assert.match(onGitHub, />View PR #7</);
  assert.match(onGitHub, /aria-label="shop: Create a pull request from staging to main"/);
  assert.doesNotMatch(onGitHub, /MR !|merge request/);
  assert.match(onGitLab, />MR !8 waiting</);
  assert.match(onGitLab, />View MR !7</);
  assert.match(onGitLab, /aria-label="panel: Create a merge request from staging to main"/);
});

test("a shallow clone can still be promoted because GitLab makes the comparison", async () => {
  const unknown = { shallow: true, pendingStaging: null, pendingProduction: null, missingInDevelopment: null };
  assert.deepEqual(await promotions(unknown), ["Promote", "Promote"]);
});

test("a cherry-pick project says that a release branch has to be chosen", async () => {
  const html = await render({
    rows: { [shop.path]: row({ status: status({ pendingStaging: 3 }) }) },
    onPromote() {},
    profiles: { [shop.path]: { stagingMode: "pick" } },
  });
  assert.match(html, /title="This project cherry-picks to staging\. Choose a prepared release branch/);
});
