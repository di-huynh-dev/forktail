import { after, test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createTestServer } from "../../../test/vite-server.mjs";

const server = await createTestServer();
after(() => server.close());

const hour = 3_600_000;
const day = 24 * hour;
const pipeline = (id, branch, status, age = hour, values = {}) => ({
  id,
  branch,
  workflow: null,
  status,
  sha: String(id).repeat(40).slice(0, 40),
  createdAt: Date.now() - age,
  url: `https://gitlab.example/acme/shop/-/pipelines/${id}`,
  ...values,
});
const project = (newest, error = null) => ({
  provider: "gitlab",
  instance: "https://gitlab.example/",
  newest,
  error,
});

async function render(value, language = "en") {
  const { default: PipelineOverviewCell } = await server.ssrLoadModule(
    "/src/pages/pipelines/components/PipelineOverviewCell.tsx",
  );
  const { I18nProvider } = await server.ssrLoadModule("/src/core/i18n/i18n.tsx");
  return renderToStaticMarkup(
    createElement(
      I18nProvider,
      { initialLanguage: language },
      createElement(PipelineOverviewCell, { repository: "shop", project: value, onOpen() {} }),
    ),
  );
}
const text = (html) =>
  html
    .replace(/<[^>]*>/g, " ")
    .replaceAll("&#x27;", "'")
    .replace(/\s+/g, " ")
    .trim();

test("every watched branch that failed lately is a button that names the repository and the branch", async () => {
  const html = await render(project([pipeline(8, "dev", "failed"), pipeline(9, "main", "failed", 2 * day)]));
  assert.equal(html.match(/<button/g).length, 2);
  assert.match(html, /aria-label="shop: open the failed pipeline of dev"/);
  assert.match(html, /aria-label="shop: open the failed pipeline of main"/);
  assert.match(html, /title="[^"]*8888888[^"]*1 hour ago/);
});

test("a failure of months ago is told without asking for attention", async () => {
  const html = await render(project([pipeline(9, "main", "failed", 90 * day)]));
  assert.doesNotMatch(html, /<button/);
  assert.match(text(html), /^Failed .+ main$/);
});

test("a success and a running pipeline are named together with their branch", async () => {
  assert.equal(text(await render(project([pipeline(9, "main", "success")]))), "Passed main");
  const running = await render(project([pipeline(9, "main", "success", day), pipeline(10, "dev", "running", 1000)]));
  assert.equal(text(running), "Running dev");
  assert.match(running, /title="[^"]*dev/);
  assert.match(running, /title="[^"]*main/);
});

test("no connection, no pipelines, an unreadable project and a first read are told apart", async () => {
  const none = await render(null);
  assert.match(none, /Not connected to GitLab or GitHub/);
  assert.equal(text(await render(project([]))), "No pipelines");
  const unreadable = await render(project(null, "gitlab.error.network"));
  assert.match(text(unreadable), /Can't be read/);
  assert.match(unreadable, /title="GitLab is unreachable/);
  assert.match(await render(undefined), /class="skeleton/);
  assert.match(await render(project(null)), /class="skeleton/);
});

test("an answer that could not be refreshed stays visible and says so", async () => {
  const html = await render(project([pipeline(9, "main", "success")], "gitlab.error.network"));
  assert.match(text(html), /^Passed/);
  assert.match(html, /GitLab is unreachable/);
});

test("on GitHub the failing workflow is named", async () => {
  const html = await render({
    ...project([
      pipeline(9, "main", "failed", hour, { workflow: "CI" }),
      pipeline(8, "main", "failed", hour, { workflow: "Pages" }),
    ]),
    provider: "github",
  });
  assert.equal(html.match(/<button/g).length, 1);
  assert.match(html, /title="[^"]*CI[^"]*Pages/);
});

test("the cell speaks Vietnamese too", async () => {
  assert.equal(text(await render(project([]), "vi")), "Không có pipeline");
});
