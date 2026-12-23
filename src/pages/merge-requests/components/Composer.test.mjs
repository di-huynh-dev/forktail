import { after, test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createTestServer } from "../../../test/vite-server.mjs";

const server = await createTestServer();
after(() => server.close());
const load = (name) => server.ssrLoadModule(`/src/pages/merge-requests/components/${name}.tsx`);
const { I18nProvider } = await server.ssrLoadModule("/src/core/i18n/i18n.tsx");
const text = (component, props) =>
  renderToStaticMarkup(createElement(I18nProvider, { initialLanguage: "en" }, createElement(component, props)))
    .replace(/&#x27;/g, "'")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ");

const branch = (name) => ({ name, sha: "a".repeat(40), default: false, protected: false });
const commit = (id) => ({ id, title: `feat: ${id}`, author_name: "Alice", created_at: "2026-12-20T08:00:00Z" });
const file = (path, values = {}) => ({
  path,
  originalPath: null,
  status: "modified",
  added: 1,
  removed: 1,
  binary: false,
  limited: false,
  patch: "@@ -1 +1 @@\n-old line\n+new line\n",
  ...values,
});
const comparison = (values = {}) => ({
  base: "b",
  commits: [commit("one"), commit("two")],
  targetOnly: [],
  files: [file("src/a.ts")],
  partial: false,
  identical: false,
  ...values,
});
const composer = (values = {}) => ({
  source: "feature/login",
  targetBranch: "dev",
  preview: {
    project: { id: 1, name: "shop", path_with_namespace: "acme/shop", web_url: "https://gitlab.example/acme/shop" },
    source: branch("feature/login"),
    target: branch("dev"),
    existing: [],
    comparison: comparison(),
    comparisonError: null,
    pipeline: null,
  },
  existing: [],
  phase: "idle",
  block: null,
  error: null,
  failure: null,
  notice: null,
  local: null,
  confirmTarget: false,
  checkedAt: Date.now(),
  title: "Login",
  description: "## Summary\n\n- <b>x</b>",
  draft: false,
  summaryOutdated: false,
  recheck() {},
  acceptServer() {},
  checkStatus() {},
  ...values,
});
const preferences = { syntaxHighlighting: false, wordWrap: false, tabWidth: 2 };
const noop = () => {};

const { default: ComposerNotice } = await load("ComposerNotice");
const notice = (values, props = {}) =>
  text(ComposerNotice, { composer: composer(values), promotion: false, onSettings: noop, onOpen: noop, ...props });

test("an open request of the same pair is offered instead of a second one", () => {
  const existing = [{ iid: 123, title: "Draft: Login", draft: true, author: { name: "Bob", username: "bob" } }];
  const shown = notice({ existing, block: "existing" });
  assert.match(shown, /already has an open draft: !123 Draft: Login · Bob View MR !123/);
});

test("an unconfirmed result offers a status check and nothing that sends again", () => {
  const shown = notice({ phase: "unknown" });
  assert.match(shown, /did not confirm.*Check status/);
  assert.doesNotMatch(shown, /Create|Retry/);
});

test("an expired sign-in keeps a way to reconnect and to try again", () => {
  assert.match(notice({ failure: { code: "unauthorized" } }), /Reconnect Retry/);
  assert.doesNotMatch(notice({ failure: { code: "forbidden" } }), /Reconnect/);
  assert.match(notice({ failure: { code: "invalid_request", reason: "Branch rule" } }), /Branch rule/);
});

test("a branch that is not on GitLab offers the push only where it can run", () => {
  const error = { code: "source_missing" };
  assert.match(
    notice({ error, preview: null, block: "loading" }, { onPush: noop }),
    /not on GitLab yet\. Push branch…/,
  );
  const other = notice({ error, preview: null, block: "loading" });
  assert.match(other, /Check it out and push it/);
  assert.doesNotMatch(other, /Push branch…/);
});

test("a comparison GitLab could not make is never shown as up to date", () => {
  const preview = { ...composer().preview, comparison: null, comparisonError: { code: "server" } };
  const shown = notice({ preview, block: "unavailable" }, { onCompare: noop });
  assert.match(shown, /Comparison unavailable\..*Retry Open in GitLab/);
  assert.doesNotMatch(shown, /Up to date|same content/);
});

test("a cherry-pick project explains why all of development is not proposed", () => {
  assert.match(notice({ source: null, block: "chooseSource" }, { promotion: true }), /release branch/);
  assert.equal(notice({ source: null, block: "chooseSource" }), "");
});

test("a diverged local branch asks to sync or to use the version on GitLab", () => {
  const local = { name: "feature/login", remoteBranch: "feature/login", ahead: 1, behind: 2 };
  assert.match(notice({ local, block: "diverged" }), /has 1 commits.*GitLab has 2.*Use the GitLab version/);
});

test("the overview shows both commits, escapes the description and never counts unknown lines as zero", async () => {
  const { default: ComposerForm } = await load("ComposerForm");
  const form = (state, profile = null) =>
    text(ComposerForm, { composer: composer(state), profile, warnings: [], onShowFiles: noop });
  assert.match(form({}), /aaaaaaaa .* 2 commits · 1 file .*\+1 −1/);
  const preview = {
    ...composer().preview,
    comparison: comparison({ partial: true, files: [file("a", { added: null })] }),
  };
  assert.match(form({ preview }), /At least 1 file .*Not available from GitLab/);
  assert.match(
    form({ targetBranch: "main" }, { productionDeploy: "tag" }),
    /deploys when a tag is created.*changes nothing/,
  );
});

test("binary and limited files show information instead of a diff", async () => {
  const { default: ComposerFiles } = await load("ComposerFiles");
  const files = (list, partial = false) =>
    text(ComposerFiles, { comparison: comparison({ files: list, partial }), preferences, onCompare: noop });
  assert.match(files([file("src/a.ts")]), /old line.*new line/);
  const nothing = { added: null, removed: null, patch: null };
  assert.match(files([file("logo.png", { ...nothing, binary: true })]), /[Bb]inary/);
  assert.match(files([file("big.json", { ...nothing, limited: true })], true), /Partial diff\..*too large/);
  assert.match(files(Array.from({ length: 1000 }, (_, i) => file(`f${i}.ts`))), /Show more \(200 of 1000\)/);
});

test("production names the project and branch, warns by path and says a tag is not created", async () => {
  const { default: ComposerConfirm } = await load("ComposerConfirm");
  const warnings = [{ key: "mergeRequests.compose.warning.risk.env", count: 1, paths: ["api/.env"] }];
  const shown = text(ComposerConfirm, {
    project: "acme/shop",
    source: "staging",
    target: "main",
    title: "Merge staging into main",
    commits: 2,
    warnings,
    profile: { productionDeploy: "tag" },
    confirm: "Create MR",
    onConfirm: noop,
    onClose: noop,
  });
  assert.match(shown, /into main\?.*acme\/shop.*staging → main.*doesn't create one.*api\/\.env.*Cancel Create MR/);
});

test("without a connection the needed instance is named", async () => {
  const { default: ComposerConnect } = await load("ComposerConnect");
  const remote = { name: "origin", host: "git.acme.test", project: "acme/shop", instance: null };
  const shown = (props) => text(ComposerConnect, { remotes: [remote], remote: undefined, onSettings: noop, ...props });
  assert.match(shown({}), /Connect git\.acme\.test.*Connect GitLab/);
  assert.match(shown({ remotes: [] }), /no GitLab remote/);
  const two = ["a", "b"].map((name) => ({ ...remote, name, instance: "https://git.acme.test/" }));
  assert.match(shown({ remotes: two }), /Choose the remote/);
});
