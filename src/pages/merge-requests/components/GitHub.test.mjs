import { after, test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createTestServer } from "../../../test/vite-server.mjs";

const server = await createTestServer();
after(() => server.close());
const { I18nProvider } = await server.ssrLoadModule("/src/core/i18n/i18n.tsx");
const { HostScope } = await server.ssrLoadModule("/src/core/hosting/wording.tsx");

const noop = () => {};
const head = "a".repeat(40);
const branch = (name) => ({ name, sha: head, default: false, protected: false });

async function html(name, props, { wording = "github", language = "en" } = {}) {
  const { default: Component } = await server.ssrLoadModule(`/src/pages/merge-requests/components/${name}.tsx`);
  return renderToStaticMarkup(
    createElement(
      I18nProvider,
      { initialLanguage: language },
      createElement(HostScope, { wording }, createElement(Component, props)),
    ),
  );
}
const plain = (markup) =>
  markup
    .replace(/&#x27;/g, "'")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ");
const ofGitLab = /gitlab|\bglab\b|merge request|\bMRs?\b|![0-9]|pipeline/i;
const onlyGitHub = (markup) => assert.doesNotMatch(markup.replace(/class="[^"]*"/g, ""), ofGitLab);

const request = (iid, values = {}) => ({
  iid,
  title: `Request ${iid}`,
  description: null,
  state: "opened",
  source_branch: "feature/login",
  target_branch: "main",
  source_project_id: 1,
  target_project_id: 1,
  author: { name: "Alice", username: "alice" },
  web_url: `https://github.com/acme/shop/pull/${iid}`,
  draft: false,
  created_at: "2026-12-20T08:00:00Z",
  updated_at: "2026-12-20T08:00:00Z",
  sha: head,
  has_conflicts: false,
  merge_status: "mergeable",
  detailed_merge_status: "mergeable",
  changes_count: "2",
  diff_refs: { base_sha: "b".repeat(40), head_sha: head, start_sha: "b".repeat(40) },
  unresolved: 0,
  pipeline: null,
  ...values,
});
const project = (requests, values = {}) => ({
  path: "/work/shop",
  name: "shop",
  clones: ["/work/shop"],
  project: "acme/shop",
  url: "https://github.com/acme/shop",
  username: "me",
  target: { provider: "github", path: "/work/shop", remote: "origin", instance: "https://github.com/" },
  requests,
  error: null,
  ...values,
});
const onGitLab = (requests, values = {}) =>
  project(requests, {
    path: "/work/panel",
    name: "panel",
    clones: ["/work/panel"],
    project: "acme/panel",
    target: { provider: "gitlab", path: "/work/panel", remote: "origin", instance: "https://gitlab.example/" },
    ...values,
  });
const list = (props, options) =>
  html(
    "MergeRequestList",
    {
      connected: true,
      projects: [],
      filter: "all",
      profiles: {},
      onFilter: noop,
      onOpen: noop,
      onRetry: noop,
      onSettings: noop,
      ...props,
    },
    options,
  );

test("an inbox with only GitHub speaks of pull requests everywhere", async () => {
  const connect = await list({ connected: false });
  assert.match(connect, /Connect GitHub to see the pull requests/);
  assert.match(connect, /Open GitHub settings/);
  const rows = await list({ projects: [project([request(7, { pipeline: { status: "failed" }, unresolved: 2 })])] });
  assert.match(rows, /shop #7/);
  assert.match(rows, /title="Review this pull request"/);
  assert.match(rows, /Checks: Failed/);
  for (const markup of [connect, rows, await list({}), await list({ projects: [project([])] })]) onlyGitHub(markup);
});

test("a project that could not be read shows the reason GitHub gave", async () => {
  const reason = "Resource protected by organization SAML enforcement.";
  const failed = await list({ projects: [project(null, { error: { code: "not_allowed", reason } })] });
  assert.match(plain(failed), /shop GitHub does not allow this for your account\. Resource protected .* Retry/);
  onlyGitHub(failed);
});

test("with both servers each row keeps the number and the words of its own", async () => {
  const markup = await list(
    {
      projects: [
        project([request(7)]),
        onGitLab([request(11)]),
        project(null, { path: "/work/api", name: "api", error: { code: "network" } }),
        onGitLab(null, { path: "/work/crm", name: "crm", error: { code: "network" } }),
      ],
    },
    { wording: "both" },
  );
  for (const text of ["shop #7", "panel !11", "Review this pull request", "Review this merge request"])
    assert.ok(markup.includes(text), text);
  assert.match(plain(markup), /api Cannot reach GitHub/);
  assert.match(plain(markup), /crm GitLab is unreachable/);
});

test("a request from a fork says so, because its branch can have the same name as the target", async () => {
  const fork = request(7, { source_project_id: 0, source_branch: "main" });
  const row = (item) => list({ projects: [project([item])] });
  assert.match(plain(await row(fork)), /main → main .*From a fork/);
  assert.doesNotMatch(await row(request(8)), /fork/i);
  const overview = (values) => html("MergeRequestOverview", { detail: detail(values), onShowFile: noop });
  assert.match(await overview({ request: fork }), />From a fork</);
  assert.doesNotMatch(await overview(), /fork/i);
});

test("the workspace names a waiting pull request by its GitHub number", async () => {
  const entries = [{ project: project([]), request: request(7) }];
  const cell = (reviews) =>
    html("ReviewCell", { repository: "shop", reviews, expanded: false, controls: "requests", onToggle: noop });
  const waiting = await cell({ provider: "github", entries, error: null });
  assert.match(waiting, /title="#7 Request 7"/);
  assert.match(waiting, /aria-label="shop: 1 pull request to review"/);
  onlyGitHub(waiting);
  onlyGitHub(await cell({ provider: "github", entries: [], error: null }));
  onlyGitHub(await cell({ provider: "github", entries: null, error: "github.error.network" }));
});

const note = (id, values = {}) => ({
  id,
  body: "Why not reuse it?",
  author: { name: "Bob", username: "bob" },
  created_at: "2026-12-21T08:00:00Z",
  system: false,
  resolvable: false,
  resolved: false,
  position: null,
  ...values,
});
const detail = (values = {}) => ({
  request: request(7),
  commits: [{ id: head, title: "feat: login", author_name: "Alice", created_at: "2026-12-20T08:00:00Z" }],
  discussions: [],
  pipelines: [],
  approvals: { approved_by: [], user_can_approve: true, user_has_approved: false },
  merge: { methods: ["merge", "squash", "rebase"], preferred: "squash" },
  ...values,
});
const bob = { user: { name: "Bob", username: "bob" } };
const actions = { onReply: noop, onResolve: noop };

test("the overview names who asked for changes", async () => {
  const markup = await html("MergeRequestOverview", {
    detail: detail({ approvals: { approved_by: [], changes_requested_by: [bob] }, pipelines: [{ status: "failed" }] }),
    onShowFile: noop,
  });
  assert.match(markup, /data-tone="warning"[^>]*>Changes requested by Bob</);
  assert.match(markup, /Checks: Failed/);
  onlyGitHub(markup);
});

test("a comment GitHub can't thread offers no reply, and nothing empty in its place", async () => {
  const overview = (discussions) =>
    html("MergeRequestOverview", { detail: detail({ discussions }), actions, onShowFile: noop });
  const general = await overview([{ id: "c", notes: [note(1)], replyable: false }]);
  assert.doesNotMatch(general, />Reply<|merge-request-note-actions/);
  const thread = await overview([{ id: "t:1", notes: [note(2, { resolvable: true })] }]);
  assert.match(thread, />Reply</);
  assert.match(thread, />Resolve</);
});

const confirm = (values = {}, provider = "github") =>
  html(
    "MergeRequestMergeDialog",
    { provider, project: "acme/shop", detail: detail(values), profile: null, onMerge: noop, onClose: noop },
    { wording: provider },
  );

test("the merge dialog asks how to merge, starting from the way the repository prefers", async () => {
  const markup = await confirm();
  assert.match(markup, /Merge #7 into main\?/);
  assert.match(markup, /role="radiogroup" aria-label="How to merge"/);
  assert.equal(markup.match(/type="radio"/g).length, 3);
  assert.match(markup, /type="radio"[^>]*checked="" value="squash"/);
  assert.match(plain(markup), /Merge commit Keeps every commit .* Squash Puts all .* Rebase Copies the commits/);
  onlyGitHub(markup);
});

test("checks that can't be read are named on the page and before the merge", async () => {
  const unreadable = { pipelines: null };
  const overview = await html("MergeRequestOverview", { detail: detail(unreadable), onShowFile: noop });
  assert.match(plain(overview), /Checks can't be read/);
  assert.match(plain(await confirm(unreadable)), /checks of this code can't be read/i);
  onlyGitHub(overview);
});

test("a repository with one way to merge states it instead of asking", async () => {
  const markup = await confirm({ merge: { methods: ["rebase"], preferred: "rebase" } });
  assert.doesNotMatch(markup, /type="radio"/);
  assert.match(plain(markup), /Rebase Copies the commits on top of the target branch/);
});

test("the branch of a fork can't be deleted from here, and the dialog says why", async () => {
  const fork = { request: request(7, { source_project_id: 9, source_branch: "main" }) };
  const markup = await confirm(fork);
  assert.match(markup, /<input type="checkbox" disabled=""/);
  assert.match(markup, /main is in a fork, so it stays there/);
  assert.doesNotMatch(await confirm(), /disabled=""|in a fork/);
  assert.doesNotMatch(await confirm({ ...fork, merge: undefined }, "gitlab"), /disabled=""|in a fork|type="radio"/);
});

test("the open requests of a pushed branch are listed by their GitHub number", async () => {
  const markup = await html("PushedRequests", {
    branch: "feature/login",
    requests: [request(7), request(8, { target_branch: "staging" })],
    onOpen: noop,
    onClose: noop,
  });
  assert.match(plain(markup), /Open pull requests from feature\/login.*#7 Request 7.*#8 Request 8/);
  onlyGitHub(markup);
});

const comparison = (values = {}) => ({
  base: "b",
  commits: [{ id: head, title: "feat: login", author_name: "Alice", created_at: "2026-12-20T08:00:00Z" }],
  targetOnly: [],
  files: [
    {
      path: "src/a.ts",
      originalPath: null,
      status: "modified",
      added: null,
      removed: null,
      binary: false,
      limited: true,
      patch: null,
    },
  ],
  partial: true,
  identical: false,
  ...values,
});
const composer = (values = {}) => ({
  source: "feature/login",
  targetBranch: "main",
  preview: {
    project: { id: 1, name: "shop", path_with_namespace: "acme/shop", web_url: "https://github.com/acme/shop" },
    source: branch("feature/login"),
    target: branch("main"),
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
  description: "",
  draft: false,
  summaryOutdated: false,
  recheck: noop,
  acceptServer: noop,
  checkStatus: noop,
  ...values,
});
const notice = (values, props = {}) =>
  html("ComposerNotice", {
    composer: composer(values),
    promotion: false,
    onSettings: noop,
    onOpen: noop,
    onCompare: noop,
    ...props,
  });

test("every notice of the form is about GitHub", async () => {
  const local = { name: "feature/login", remoteBranch: "feature/login", ahead: 1, behind: 2 };
  const shown = await Promise.all([
    notice({ existing: [request(7, { draft: true })], block: "existing" }),
    notice({ phase: "unknown" }),
    notice({ error: { code: "source_missing" }, preview: null, block: "loading" }),
    notice({ failure: { code: "refused", reason: "No commits between main and feature/login" } }),
    notice({ preview: { ...composer().preview, comparison: null }, block: "unavailable" }),
    notice({ local, block: "diverged" }),
    notice({ local: { ...local, behind: 0 } }),
    notice({ confirmTarget: true }),
    notice({ notice: "stale" }),
    notice({ notice: "notCreated" }),
    notice({ block: "sameBranch" }),
    notice({ block: "identical" }),
  ]);
  shown.forEach(onlyGitHub);
  assert.match(plain(shown[0]), /#7 Request 7 .* View PR #7/);
  assert.match(plain(shown[3]), /GitHub refused this request\. No commits between/);
});

test("a missing gh or an expired sign-in keeps a way to reconnect", async () => {
  for (const code of ["gh_missing", "gh_auth", "gh_timeout", "unauthorized", "not_connected"])
    assert.match(plain(await notice({ failure: { code } })), /Reconnect Retry/, code);
  assert.doesNotMatch(plain(await notice({ failure: { code: "not_allowed" } })), /Reconnect/);
});

test("the form, its files and the production question are about GitHub", async () => {
  const profile = { productionDeploy: "tag" };
  const warnings = [
    { key: "mergeRequests.compose.warning.partial" },
    { key: "mergeRequests.compose.warning.pipelineFailed", branch: "feature/login" },
  ];
  const shown = await Promise.all([
    html("ComposerForm", { composer: composer(), profile, warnings, onShowFiles: noop }),
    html("ComposerFiles", {
      comparison: comparison(),
      preferences: { syntaxHighlighting: false, wordWrap: false, tabWidth: 2 },
      onCompare: noop,
    }),
    html("ComposerConfirm", {
      project: "acme/shop",
      source: "staging",
      target: "main",
      title: "Merge staging into main",
      commits: 1,
      warnings,
      profile,
      confirm: "Create PR",
      onConfirm: noop,
      onClose: noop,
    }),
  ]);
  shown.forEach(onlyGitHub);
  assert.match(plain(shown[1]), /Open on GitHub/);
  assert.match(plain(shown[2]), /Create a pull request into main\?/);
});

test("the form asks to connect the server its remote is on", async () => {
  const connect = (props, options) => html("ComposerConnect", { onSettings: noop, ...props }, options);
  const remote = { provider: "github", name: "origin", host: "github.com", project: "acme/shop" };
  const known = { ...remote, instance: "https://github.com/" };
  const asked = await connect({ remotes: [known], remote: known });
  assert.match(plain(asked), /Connect github\.com to create pull requests.*Connect GitHub/);
  onlyGitHub(asked);
  const other = { ...remote, provider: "gitlab", host: "git.acme.example", instance: null };
  const unknown = await connect({ remotes: [other], remote: other }, { wording: "both" });
  assert.match(plain(unknown), /Connect git\.acme\.example to create merge or pull requests.*Connect GitLab or GitHub/);
});

test("nothing is left untranslated in Vietnamese", async () => {
  const shown = await Promise.all([
    html(
      "MergeRequestMergeDialog",
      { provider: "github", project: "acme/shop", detail: detail(), profile: null, onMerge: noop, onClose: noop },
      { language: "vi" },
    ),
    list({ projects: [project([request(7)])] }, { language: "vi" }),
  ]);
  for (const markup of shown) {
    assert.doesNotMatch(markup, /(merge|pull|review)Requests\./);
    onlyGitHub(markup);
  }
  assert.match(shown[0], /Cách merge/);
});
