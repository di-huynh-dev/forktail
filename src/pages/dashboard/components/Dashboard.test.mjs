import { after, test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createTestServer } from "../../../test/vite-server.mjs";

const server = await createTestServer();
after(() => server.close());

const status = (path, values = {}) => ({
  path,
  root: path,
  commonDir: `${path}/.git`,
  bare: false,
  branch: "main",
  head: "a".repeat(40),
  upstream: "origin/main",
  upstreamHead: null,
  upstreamGone: false,
  ahead: 0,
  behind: 0,
  changes: 0,
  untracked: 0,
  conflicts: 0,
  operation: null,
  lastFetch: null,
  problem: null,
  error: null,
  ...values,
});
const row = (name, values = {}, extra = {}) => ({
  path: `/work/${name}`,
  name,
  hint: null,
  status: values && status(`/work/${name}`, values),
  failed: 0,
  reviews: 0,
  fetching: false,
  fetchError: null,
  health: [],
  pipeline: null,
  review: null,
  details: null,
  ...extra,
});
const nothing = () => {};
const actions = Object.fromEntries(
  [
    "onOpen",
    "onEditor",
    "onTerminal",
    "onFetch",
    "onPull",
    "onShow",
    "onCopyCommand",
    "onCopyPath",
    "onLocate",
    "onRemove",
    "onRetry",
  ].map((name) => [name, nothing]),
);
const groups = [
  { id: "acme", name: "acme", rows: [row("shop", { changes: 2 }), row("api", { behind: 1 }), row("panel")] },
  { id: null, name: null, rows: [row("notes")] },
];

async function render(props = {}, view = {}, language = "en") {
  const { default: Dashboard } = await server.ssrLoadModule("/src/pages/dashboard/components/Dashboard.tsx");
  const { I18nProvider } = await server.ssrLoadModule("/src/core/i18n/i18n.tsx");
  return renderToStaticMarkup(
    createElement(
      I18nProvider,
      { initialLanguage: language },
      createElement(Dashboard, {
        active: true,
        groups,
        view: { filter: "all", search: "", group: "all", ...view },
        updatedAt: new Date(2026, 11, 23, 9, 12).getTime(),
        connected: { pipelines: true, review: true },
        notice: null,
        progress: null,
        editors: [],
        actions,
        onView: nothing,
        onRefresh: nothing,
        onAdd: nothing,
        onOpenRepository: nothing,
        onPull: nothing,
        onConnect: nothing,
        ...props,
      }),
    ),
  );
}
const text = (html) =>
  html
    .replace(/<[^>]*>/g, " ")
    .replaceAll("&#x27;", "'")
    .replace(/\s+/g, " ")
    .trim();

test("the page names itself, says when it was read and offers what can be done for all", async () => {
  const html = await render();
  assert.match(html, /<h1[^>]*>Workspace<\/h1>/);
  assert.match(text(html), /Updated 9:12\sAM/);
  for (const label of ["Add projects…", "Fetch all", "Pull…"]) assert.ok(text(html).includes(label), label);
});

test("each filter shows how many repositories it holds and the pressed one decides the rows", async () => {
  const html = await render({}, { filter: "uncommitted" });
  assert.match(html, /aria-pressed="false"[^>]*>All <span[^>]*>4</);
  assert.match(html, /aria-pressed="false"[^>]*>Needs attention <span[^>]*>2</);
  assert.match(html, /aria-pressed="true"[^>]*>Uncommitted <span[^>]*>1</);
  assert.match(html, /aria-pressed="false"[^>]*>To pull <span[^>]*>1</);
  assert.match(html, /title="\/work\/shop"/);
  assert.doesNotMatch(html, /title="\/work\/(api|panel|notes)"/);
  assert.match(html, /role="status"[^>]*>1 of 4 repositories shown</);
});

test("fetching says how many repositories it touches once some are hidden", async () => {
  assert.match(text(await render({}, { filter: "uncommitted" })), /Fetch 1 shown/);
  assert.match(text(await render({}, { search: "s" })), /Fetch 2 shown/);
  assert.match(text(await render({ progress: { done: 3, total: 4 } })), /Fetching 3 of 4…/);
});

test("a number that is still being read says so, and nothing is counted without a connection", async () => {
  const reading = await render({ groups: [{ id: null, name: null, rows: [row("shop", null, { failed: null })] }] });
  assert.match(reading, />Uncommitted <span[^>]*>…</);
  const partial = [{ id: null, name: null, rows: [row("a", {}, { failed: 1 }), row("b", {}, { failed: null })] }];
  assert.match(await render({ groups: partial }), />Failed pipelines <span[^>]*>1…</);
  const offline = await render({ connected: { pipelines: false, review: false } });
  assert.match(offline, />Failed pipelines <span[^>]*>–</);
  assert.match(offline, />To review <span[^>]*>–</);
});

test("the group can be chosen only when there are several", async () => {
  const html = await render();
  assert.match(html, /<select[^>]*aria-label="Group"/);
  assert.match(text(html), /All groups acme No group/);
  assert.doesNotMatch(await render({ groups: groups.slice(0, 1) }), /<select/);
});

test("no projects, no result, still reading and no connection are told apart", async () => {
  const none = text(await render({ groups: [] }));
  assert.match(none, /No projects yet/);
  assert.match(none, /Open a repository…/);
  assert.doesNotMatch(none, /Needs attention/);
  const search = text(await render({}, { search: "zebra" }));
  assert.match(search, /Nothing matches “zebra”/);
  assert.match(search, /Clear search/);
  const empty = text(await render({}, { filter: "review" }));
  assert.match(empty, /No merge requests are waiting for you/);
  assert.match(empty, /Show all/);
  const unread = [{ id: null, name: null, rows: [row("shop", null)] }];
  const reading = await render({ groups: unread }, { filter: "uncommitted" });
  assert.match(reading, /class="skeleton/);
  assert.doesNotMatch(reading, /No repository has/);
  const disconnected = text(await render({ connected: { pipelines: false, review: false } }, { filter: "pipelines" }));
  assert.match(disconnected, /Connect GitLab or GitHub…/);
});

test("a problem with the network is one line with a way to try again", async () => {
  const html = await render({ notice: "gitlab.error.network" });
  assert.equal(html.match(/GitLab is unreachable/g).length, 1);
  assert.match(html, /role="alert"[^>]*>.*Retry/s);
});

test("pipelines that could not be read are never presented as passing", async () => {
  const unread = [{ id: null, name: null, rows: [row("shop", {}, { unknown: ["pipelines"] }), row("api")] }];
  const html = await render({ groups: unread }, { filter: "pipelines" });
  assert.match(html, />Failed pipelines <span[^>]*>\?</);
  assert.match(text(html), /1 repository could not be read, so something may be missing here\. Retry/);
  assert.doesNotMatch(html, /No watched branch/);
});

test("with a search the page only speaks for what was searched", async () => {
  const html = text(await render({}, { filter: "uncommitted", search: "api" }));
  assert.match(html, /The only repository in this search or group does not match the filter/);
  assert.doesNotMatch(html, /No repository has uncommitted changes/);
});

test("pulling says how many repositories it touches once some are hidden", async () => {
  assert.match(text(await render({}, { filter: "uncommitted" })), /Pull 1 shown…/);
});
