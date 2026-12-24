import { after, test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createTestServer } from "../../../test/vite-server.mjs";

const server = await createTestServer();
after(() => server.close());

const request = (iid, values = {}) => ({
  iid,
  title: `Request ${iid}`,
  source_branch: "feature/login",
  target_branch: "staging",
  author: { name: "Alice", username: "alice" },
  web_url: `https://gitlab.example/acme/shop/-/merge_requests/${iid}`,
  draft: false,
  created_at: new Date(Date.now() - 3 * 3_600_000).toISOString(),
  has_conflicts: false,
  merge_status: "can_be_merged",
  unresolved: 0,
  pipeline: null,
  ...values,
});
const entries = (...requests) =>
  requests.map((item) => ({
    project: { path: "/work/shop", name: "shop", target: { provider: "gitlab" } },
    request: item,
  }));

async function render(name, props, language = "en") {
  const { default: Component } = await server.ssrLoadModule(`/src/pages/merge-requests/components/${name}.tsx`);
  const { I18nProvider } = await server.ssrLoadModule("/src/core/i18n/i18n.tsx");
  return renderToStaticMarkup(
    createElement(I18nProvider, { initialLanguage: language }, createElement(Component, props)),
  );
}
const cell = (reviews, values = {}) =>
  render("ReviewCell", {
    repository: "shop",
    reviews,
    expanded: false,
    controls: "requests",
    onToggle() {},
    ...values,
  });

test("waiting requests are a button that names the repository and opens their list", async () => {
  const html = await cell({ entries: entries(request(11), request(12)), error: null });
  assert.match(html, /<button[^>]*aria-expanded="false"[^>]*aria-label="shop: 2 merge requests to review"/);
  assert.match(html, />2 to review</);
  assert.doesNotMatch(html, /aria-controls/);
  const open = await cell({ entries: entries(request(11)), error: null }, { expanded: true });
  assert.match(open, /aria-expanded="true"[^>]*aria-controls="requests"/);
  assert.match(open, /aria-label="shop: 1 merge request to review"/);
});

test("nothing to review, no GitLab, an error and a first read are told apart", async () => {
  assert.match(await cell({ entries: [], error: null }), /No merge requests to review/);
  assert.match(await cell(null), /Not connected to GitLab/);
  const unreadable = await cell({ entries: null, error: "gitlab.error.network" });
  assert.match(unreadable, /Can&#x27;t be read/);
  assert.match(unreadable, /title="GitLab is unreachable/);
  assert.match(await cell(undefined), /class="skeleton/);
  assert.match(await cell({ entries: null, error: null }), /class="skeleton/);
});

test("each request shows its number, author, branches and what holds it back", async () => {
  const html = await render("MergeRequestRows", {
    label: "Merge requests of shop",
    entries: entries(
      request(11, { has_conflicts: true, unresolved: 2, pipeline: { status: "failed" } }),
      request(12, { unresolved: 1 }),
    ),
    onOpen() {},
  });
  assert.match(html, /<ul[^>]*aria-label="Merge requests of shop"/);
  assert.equal(html.match(/<button/g).length, 2);
  for (const text of ["!11", "Request 11", "Alice", "feature/login", "staging", "3 hours ago"])
    assert.ok(html.includes(text), text);
  for (const text of ["Conflicts", "2 unresolved", "Pipeline: Failed", "1 unresolved"])
    assert.ok(html.includes(text), text);
  assert.match(html, /title="Review this merge request"/);
});
