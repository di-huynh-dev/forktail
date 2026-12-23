import { after, test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createTestServer } from "../../../test/vite-server.mjs";

const server = await createTestServer();
after(() => server.close());

const minutes = (count) => Math.floor(Date.now() / 1000) - count * 60;
const status = (path, values = {}) => ({
  path,
  root: path,
  commonDir: `${path}/.git`,
  bare: false,
  branch: "main",
  head: "abc1234".padEnd(40, "0"),
  upstream: "origin/main",
  upstreamHead: null,
  upstreamGone: false,
  ahead: 0,
  behind: 0,
  changes: 0,
  untracked: 0,
  conflicts: 0,
  operation: null,
  lastFetch: { at: minutes(2), failed: false },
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
  pipeline: createElement("i", null, `pipeline of ${name}`),
  review: createElement("i", null, `review of ${name}`),
  details: null,
  ...extra,
});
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
  ].map((name) => [name, () => {}]),
);
const editors = [
  { id: "code", name: "VS Code", command: "code", found: true },
  { id: "cursor", name: "Cursor", command: "cursor", found: false },
];

async function render(rows, props = {}, language = "en") {
  const { default: DashboardTable } = await server.ssrLoadModule("/src/pages/dashboard/components/DashboardTable.tsx");
  const { I18nProvider } = await server.ssrLoadModule("/src/core/i18n/i18n.tsx");
  return renderToStaticMarkup(
    createElement(
      I18nProvider,
      { initialLanguage: language },
      createElement(DashboardTable, {
        groups: [{ id: null, name: null, rows }],
        editors,
        actions,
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
const line = (html, name) => {
  const rows = html.split("<tr").filter((part) => part.includes(`/work/${name}"`));
  assert.equal(rows.length, 1, `${name}: ${rows.length} rows`);
  return `<tr${rows[0]}`;
};

test("the sample workspace shows the state of each of its six repositories", async () => {
  const html = await render([
    row("storefront"),
    row("orders-api", { behind: 2 }),
    row("payments-api", { changes: 3, upstream: null, branch: "feature/refunds" }),
    row("inventory", { ahead: 1, behind: 1 }),
    row("notifications", { changes: 2, conflicts: 1, operation: "merge" }),
    row("reports", { problem: "missing", error: "gone" }),
  ]);
  assert.match(text(line(html, "storefront")), /storefront main No changes Up to date/);
  assert.match(text(line(html, "orders-api")), /No changes ↓2 2 commits to pull/);
  assert.match(text(line(html, "payments-api")), /feature\/refunds 3 changes Not tracked/);
  assert.match(text(line(html, "inventory")), /Diverged ↑1 1 commit to push ↓1 1 commit to pull/);
  assert.match(text(line(html, "notifications")), /Merge stopped 1 conflict Up to date/);
  assert.match(text(line(html, "reports")), /Folder not found \/work\/reports Locate… Remove/);
});

test("the name opens the repository, the other buttons name what they do and where", async () => {
  const html = line(await render([row("shop")]), "shop");
  assert.match(html, /<th scope="row"[^>]*title="\/work\/shop"[^>]*>.*?<button[^>]*>shop<\/button>/);
  assert.match(html, /aria-label="Open shop in VS Code"/);
  assert.match(html, /aria-label="Open shop in a terminal"/);
  assert.match(html, /aria-haspopup="menu"[^>]*aria-label="More actions for shop"/);
  assert.doesNotMatch(html, /in Cursor/);
});

test("repositories with the same name show the folder that tells them apart", async () => {
  const html = await render([row("shop", {}, { hint: "clients" })]);
  assert.match(text(html), /shop clients/);
});

test("a row that was never read is a placeholder instead of a claim", async () => {
  const unread = line(await render([row("shop", null)]), "shop");
  assert.match(unread, /dashboard-loading/);
  assert.doesNotMatch(unread, /No changes|Up to date|Never fetched/);
});

test("detached, empty and bare repositories say what they are", async () => {
  const html = await render([
    row("detached", { branch: null, upstream: null }),
    row("empty", { head: null }),
    row("mirror", { bare: true, upstream: null }),
  ]);
  assert.match(text(line(html, "detached")), /Detached at abc1234 No changes Not tracked/);
  assert.match(text(line(html, "empty")), /main No commits yet No changes/);
  assert.doesNotMatch(text(line(html, "empty")), /Up to date/);
  assert.match(text(line(html, "mirror")), /Bare repository/);
  assert.doesNotMatch(text(line(html, "mirror")), /Not tracked|No changes/);
});

test("a deleted upstream is not reported as up to date", async () => {
  const html = text(line(await render([row("shop", { upstreamGone: true })]), "shop"));
  assert.match(html, /Upstream deleted/);
  assert.doesNotMatch(html, /Up to date/);
});

test("stopped operations are named, with their changes when there are any", async () => {
  const names = { merge: "Merge", rebase: "Rebase", "cherry-pick": "Cherry-pick", revert: "Revert" };
  for (const [operation, name] of Object.entries(names)) {
    const html = text(line(await render([row("shop", { operation, changes: 4 })]), "shop"));
    assert.match(html, new RegExp(`${name} stopped 4 changes`));
  }
});

test("a repository that cannot be read explains itself and offers a way out", async () => {
  const html = await render([
    row("plain", { problem: "notRepository", error: "not a repository" }),
    row("locked", { problem: "unreadable", error: "repository.error.headUnreadable" }),
  ]);
  assert.match(text(line(html, "plain")), /Not a Git repository .*Remove/);
  assert.doesNotMatch(line(html, "plain"), /Locate/);
  assert.match(text(line(html, "locked")), /Can't be read Could not read HEAD.*Retry/);
  assert.match(line(html, "locked"), /aria-label="Read locked again"/);
});

test("the last column says when the numbers were fetched, and that a fetch failed", async () => {
  const html = await render([
    row("fresh"),
    row("never", { lastFetch: null }),
    row("failed", { lastFetch: { at: minutes(5), failed: true } }),
    row("running", {}, { fetching: true }),
    row("offline", {}, { fetchError: "fetch.error.noRemotes" }),
  ]);
  assert.match(text(line(html, "fresh")), /2 minutes ago/);
  assert.match(text(line(html, "never")), /Never fetched/);
  assert.match(text(line(html, "failed")), /Failed 5 minutes ago/);
  assert.match(line(html, "failed"), /The last fetch failed, so these numbers may be old/);
  assert.doesNotMatch(line(html, "fresh"), /may be old/);
  assert.match(text(line(html, "running")), /Fetching…/);
  assert.match(line(html, "offline"), /<button[^>]*aria-expanded="false"[^>]*>Failed/);
});

test("groups have their own heading with their size, a single list has none", async () => {
  const grouped = await render([], {
    groups: [
      { id: "acme", name: "acme", rows: [row("shop"), row("panel")] },
      { id: null, name: null, rows: [row("notes")] },
    ],
  });
  assert.match(grouped, /<th[^>]*scope="rowgroup"[^>]*>acme <span[^>]*>2<\/span>/);
  assert.match(grouped, /scope="rowgroup"[^>]*>No group <span[^>]*>1<\/span>/);
  assert.doesNotMatch(await render([row("shop")]), /rowgroup/);
});

test("the list of merge requests follows its repository", async () => {
  const html = await render([row("shop", {}, { details: createElement("ul", null, "the requests") }), row("panel")]);
  assert.ok(html.indexOf("review of shop") < html.indexOf("the requests"));
  assert.ok(html.indexOf("the requests") < html.indexOf("review of panel"));
});

test("the table speaks Vietnamese too", async () => {
  const html = text(await render([row("shop", { problem: "missing" }), row("panel", { behind: 1 })], {}, "vi"));
  assert.match(html, /Không tìm thấy thư mục/);
  assert.match(html, /Không có thay đổi/);
});

test("the next step is on the row itself, says why and names its repository", async () => {
  const health = [
    { id: "behind", tone: "warning", values: { count: 2, upstream: "origin/main" }, action: { kind: "pull" } },
  ];
  const html = line(await render([row("shop", { behind: 2 }, { health })]), "shop");
  assert.match(html, /<button[^>]*class="dashboard-next"[^>]*aria-label="Pull…: shop"[^>]*>Pull…<\/button>/);
  assert.match(html, /class="dashboard-next"[^>]*title="[^"]*origin\/main[^"]*"/);
  const fetching = [{ id: "neverFetched", tone: "info", values: {}, action: { kind: "fetch" } }];
  const busy = line(await render([row("shop", {}, { health: fetching, fetching: true })]), "shop");
  assert.match(busy, /class="dashboard-next"[^>]*disabled=""/);
  assert.doesNotMatch(await render([row("shop")]), /dashboard-next/);
});
