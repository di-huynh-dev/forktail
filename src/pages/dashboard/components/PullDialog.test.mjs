import { after, test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createTestServer } from "../../../test/vite-server.mjs";

const server = await createTestServer();
after(() => server.close());

const item = (name, values = {}) => ({
  path: `/work/${name}`,
  name,
  branch: "main",
  source: "origin/main",
  head: "a".repeat(40),
  upstream: "b".repeat(40),
  commits: 2,
  untracked: 0,
  ...values,
});
const skip = (name, reason, detail = null) => ({ path: `/work/${name}`, name, reason, detail });
const plan = (values = {}) => ({ ready: [], skipped: [], current: 0, ...values });
const nothing = () => {};

async function render(state, chosen = [], language = "en") {
  const { default: PullDialog } = await server.ssrLoadModule("/src/pages/dashboard/components/PullDialog.tsx");
  const { I18nProvider } = await server.ssrLoadModule("/src/core/i18n/i18n.tsx");
  return renderToStaticMarkup(
    createElement(
      I18nProvider,
      { initialLanguage: language },
      createElement(PullDialog, {
        state,
        chosen: new Set(chosen.map((name) => `/work/${name}`)),
        onChoose: nothing,
        onConfirm: nothing,
        onOpen: nothing,
        onClose: nothing,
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

test("while it checks, the dialog counts and offers only to cancel", async () => {
  const html = await render({ step: "checking", done: 3, total: 12 });
  assert.match(text(html), /Checking 3 of 12…/);
  assert.match(html, /<progress[^>]*max="12"[^>]*value="3"|<progress[^>]*value="3"[^>]*max="12"/);
  assert.match(text(html), /Cancel$/);
  assert.doesNotMatch(html, /class="primary"/);
});

test("before anything moves, every repository is listed with what happens to it", async () => {
  const html = await render(
    {
      step: "review",
      plan: plan({
        ready: [item("api"), item("web", { branch: "dev", source: "origin/dev", commits: 1, untracked: 2 })],
        skipped: [skip("shop", "changes"), skip("panel", "fetchFailed", "fetch.error.noRemotes")],
        current: 5,
      }),
    },
    ["api"],
  );
  const shown = text(html);
  assert.match(shown, /api main ← origin\/main 2 commits/);
  assert.match(shown, /web dev ← origin\/dev 1 commit .*2 new files stay/);
  assert.match(html, /<input[^>]*type="checkbox"[^>]*checked=""[^>]*>.*?api/s);
  assert.equal(html.match(/checked=""/g).length, 1);
  assert.match(shown, /shop Has uncommitted changes/);
  assert.match(shown, /panel Fetch failed/);
  assert.match(shown, /5 repositories are already up to date/);
  assert.match(html, /<button[^>]*class="primary"[^>]*>Pull 1 repository<\/button>/);
});

test("the confirmation cannot be pressed without a choice", async () => {
  const html = await render({ step: "review", plan: plan({ ready: [item("api")] }) });
  assert.match(html, /<button[^>]*class="primary"[^>]*disabled=""|<button[^>]*disabled=""[^>]*class="primary"/);
});

test("with nothing to pull there is only a reason and a way out", async () => {
  const html = await render({ step: "review", plan: plan({ current: 3 }) });
  assert.match(text(html), /Nothing to pull/);
  assert.match(text(html), /3 repositories are already up to date/);
  assert.match(text(html), /Close$/);
  assert.doesNotMatch(html, /class="primary"/);
});

test("every reason has its own words", async () => {
  const reasons = {
    unreadable: "Can't be read",
    busy: "Another operation is running",
    bare: "Bare repository",
    empty: "No commits yet",
    detached: "No branch is checked out",
    operation: "An operation was not finished",
    conflicts: "Has conflicts",
    noUpstream: "The branch has no upstream",
    upstreamDeleted: "The upstream was deleted",
    diverged: "Diverged",
  };
  const skipped = Object.keys(reasons).map((reason) => skip(reason, reason));
  const shown = text(await render({ step: "review", plan: plan({ skipped }) }));
  for (const words of Object.values(reasons)) assert.ok(shown.includes(words), words);
  assert.doesNotMatch(shown, /dashboard\./);
});

test("the result tells what moved from what failed, with Git's words", async () => {
  const html = await render({
    step: "done",
    plan: plan({ ready: [item("api"), item("web")], skipped: [skip("shop", "changes")], current: 1 }),
    results: [
      { ...item("api"), error: null },
      { ...item("web"), error: "pull.error.uncommittedChanges" },
    ],
  });
  const shown = text(html);
  assert.match(shown, /1 moved forward, 1 failed/);
  assert.match(shown, /api main moved forward 2 commits/);
  assert.match(shown, /web .*This repository has uncommitted changes/);
  assert.match(shown, /Close$/);
});

test("while it pulls, the dialog counts and cannot be confirmed twice", async () => {
  const html = await render({ step: "pulling", plan: plan({ ready: [item("api")] }), done: 0, total: 1 }, ["api"]);
  assert.match(text(html), /Pulling 0 of 1…/);
  assert.doesNotMatch(html, /class="primary"/);
});
