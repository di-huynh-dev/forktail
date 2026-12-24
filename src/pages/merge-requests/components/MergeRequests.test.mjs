import { after, test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createTestServer } from "../../../test/vite-server.mjs";

const server = await createTestServer();
after(() => server.close());

const head = "a".repeat(40);
const request = (iid, values = {}) => ({
  iid,
  title: `Request ${iid}`,
  description: null,
  state: "opened",
  source_branch: "feature/login",
  target_branch: "staging",
  source_project_id: 1,
  target_project_id: 1,
  author: { name: "Alice", username: "alice" },
  web_url: `https://gitlab.example/acme/shop/-/merge_requests/${iid}`,
  draft: false,
  created_at: "2026-12-20T08:00:00Z",
  updated_at: "2026-12-20T08:00:00Z",
  sha: head,
  has_conflicts: false,
  merge_status: "can_be_merged",
  changes_count: "2",
  diff_refs: { base_sha: "b".repeat(40), head_sha: head, start_sha: "c".repeat(40) },
  unresolved: 0,
  pipeline: null,
  ...values,
});
const project = (requests, values = {}) => ({
  path: "/work/shop",
  name: "shop",
  project: "acme/shop",
  username: "me",
  target: { provider: "gitlab", path: "/work/shop", remote: "origin", instance: "https://gitlab.example/" },
  requests,
  error: null,
  ...values,
});
const note = (id, values = {}) => ({
  id,
  body: "Why **not** reuse it?",
  author: { name: "Bob", username: "bob" },
  created_at: "2026-12-21T08:00:00Z",
  system: false,
  resolvable: true,
  resolved: false,
  position: null,
  ...values,
});
const position = {
  position_type: "text",
  head_sha: head,
  old_path: "src/a.ts",
  new_path: "src/a.ts",
  old_line: null,
  new_line: 2,
};

async function render(name, props, language = "en") {
  const { default: Component } = await server.ssrLoadModule(`/src/pages/merge-requests/components/${name}.tsx`);
  const { I18nProvider } = await server.ssrLoadModule("/src/core/i18n/i18n.tsx");
  return renderToStaticMarkup(
    createElement(I18nProvider, { initialLanguage: language }, createElement(Component, props)),
  );
}
const list = (props) =>
  render("MergeRequestList", {
    connected: true,
    projects: [],
    filter: "all",
    profiles: {},
    onFilter() {},
    onOpen() {},
    onRetry() {},
    onSettings() {},
    ...props,
  });

test("each request shows its project, author, branches and what holds it back", async () => {
  const html = await list({
    projects: [
      project([
        request(11, { has_conflicts: true, unresolved: 2, pipeline: { status: "failed" } }),
        request(12, { draft: true, merge_status: "unchecked", unresolved: 1 }),
        request(13),
      ]),
    ],
  });
  assert.match(html, /Request 11/);
  assert.match(html, /shop !11/);
  assert.match(html, /Alice/);
  assert.match(html, /feature\/login/);
  for (const text of ["Conflicts", "2 unresolved", "Pipeline: Failed", "Draft", "1 unresolved", "No conflicts"])
    assert.ok(html.includes(text), text);
});

test("the filters count their own requests and the pressed one decides the rows", async () => {
  const projects = [
    project([request(1), request(2, { author: { name: "Me", username: "me" } }), request(3, { draft: true })]),
  ];
  const html = await list({ projects, filter: "waiting" });
  assert.match(html, /aria-pressed="true"[^>]*>Waiting for me <span[^>]*>1</);
  assert.match(html, /aria-pressed="false"[^>]*>Mine <span[^>]*>1</);
  assert.match(html, /aria-pressed="false"[^>]*>All <span[^>]*>3</);
  assert.match(html, /Request 1/);
  assert.doesNotMatch(html, /Request 2|Request 3/);
});

test("an empty filter says so and offers the other requests, unlike an empty inbox", async () => {
  const filtered = await list({
    projects: [project([request(1, { draft: true })])],
    filter: "waiting",
  });
  assert.match(filtered, /Nothing is waiting for you/);
  assert.match(filtered, /Show all 1/);
  const empty = await list({ projects: [project([])], filter: "waiting" });
  assert.match(empty, /Nothing is waiting for you/);
  assert.doesNotMatch(empty, /Show all/);
});

test("one failed project keeps its own error and leaves the others readable", async () => {
  const html = await list({
    projects: [
      project([request(1)]),
      project(null, { path: "/work/panel", name: "panel", error: { code: "network" } }),
    ],
  });
  assert.match(html, /Request 1/);
  assert.match(html, /role="alert"[^>]*>.*panel.*GitLab is unreachable/s);
  assert.match(html, /Retry/);
});

test("loading, no connection and no GitLab project are told apart", async () => {
  assert.match(await list({ projects: null }), /aria-label="Loading…"/);
  assert.match(await list({ projects: [project(null)] }), /aria-label="Loading…"/);
  assert.match(await list({ connected: false, projects: [] }), /Open GitLab settings/);
  assert.match(await list({ projects: [] }), /None of your repositories/);
});

const hunksOf = async (patch) => (await server.ssrLoadModule("/src/core/diff/diff.ts")).parsePatch(patch);
const patch = "@@ -1,3 +1,3 @@\n same\n-old line\n+new line\n tail\n";
const table = async (props) =>
  render("MergeRequestDiffTable", {
    hunks: await hunksOf(patch),
    syntax: { old: new Map(), new: new Map() },
    mode: "inline",
    wordWrap: true,
    tabWidth: 4,
    lines: new Map([["new:2", [{ id: "t", notes: [note(1, { position })] }]]]),
    ...props,
  });

test("a comment appears right below its line in both layouts", async () => {
  for (const mode of ["inline", "split"]) {
    const html = await table({ mode });
    const line = html.indexOf("new line");
    const comment = html.indexOf("<strong>not</strong>");
    const tail = html.indexOf("tail");
    assert.ok(line > 0 && line < comment && comment < tail, `${mode}: ${line} ${comment} ${tail}`);
    assert.match(html, new RegExp(`colspan="${mode === "split" ? 4 : 3}" class="merge-request-notes"`, "i"));
  }
  assert.doesNotMatch(await table({ lines: new Map() }), /merge-request-notes/);
});

const detail = (values = {}) => ({
  request: request(11, { description: "Adds **login**\n\n<script>alert(1)</script>" }),
  commits: [],
  discussions: [],
  pipelines: [],
  approvals: { approved_by: [] },
  ...values,
});
const overview = (values) => render("MergeRequestOverview", { detail: detail(values), onShowFile() {} });

test("the overview renders the description as text and says when CI did not check the code", async () => {
  const html = await overview();
  assert.match(html, /<strong>login<\/strong>/);
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /Not checked by CI/);
  assert.match(html, /Not approved yet/);
  assert.match(html, /No comments yet/);
});

test("the overview names approvers, the last pipeline and where a comment was written", async () => {
  const html = await overview({
    approvals: { approved_by: [{ user: { name: "Bob", username: "bob" } }] },
    pipelines: [
      { id: 2, status: "success", web_url: "" },
      { id: 1, status: "failed", web_url: "" },
    ],
    discussions: [
      { id: "s", notes: [note(1, { system: true, body: "added 1 commit" })] },
      { id: "r", notes: [note(2, { resolved: true, position: { ...position, head_sha: "f".repeat(40) } })] },
      { id: "o", notes: [note(3, { position }), note(4, { body: "Done" })] },
    ],
  });
  assert.match(html, /Approved by Bob/);
  assert.match(html, /Pipeline: Passed/);
  assert.doesNotMatch(html, /Pipeline: Failed|added 1 commit/);
  assert.match(html, /src\/a\.ts:2/);
  assert.match(html, /earlier version/);
  assert.ok(html.indexOf("Unresolved") < html.indexOf(">Resolved"), "open discussions come first");
});

test("unreadable pipelines and approvals are not presented as missing", async () => {
  const html = await overview({ pipelines: null, approvals: null });
  assert.doesNotMatch(html, /Not checked by CI|Not approved yet/);
  assert.match(html, /Pipelines can&#x27;t be read/);
});

test("everything is translated in Vietnamese", async () => {
  const html = await render(
    "MergeRequestOverview",
    { detail: detail({ discussions: [{ id: "o", notes: [note(1, { position })] }] }), onShowFile() {} },
    "vi",
  );
  assert.doesNotMatch(html, /mergeRequests\./);
  assert.match(html, /Chưa được duyệt/);
});

const actions = { onReply() {}, onResolve() {} };

test("a reviewer can reply, resolve and reopen, and a reader sees none of it", async () => {
  const discussions = [
    { id: "o", notes: [note(1, { position })] },
    { id: "r", notes: [note(2, { resolved: true })] },
    { id: "p", notes: [note(3, { resolvable: false })] },
  ];
  const html = await render("MergeRequestOverview", { detail: detail({ discussions }), onShowFile() {}, actions });
  assert.equal(html.match(/>Reply</g).length, 3);
  assert.equal(html.match(/>Resolve</g).length, 1);
  assert.equal(html.match(/>Reopen</g).length, 1);
  assert.doesNotMatch(await overview({ discussions }), />Reply<|>Resolve<|>Reopen</);
});

test("each changed line offers a comment, with one stop for the keyboard", async () => {
  const commenting = { open: "new:2", onOpen() {}, form: () => createElement("p", null, "the form") };
  const html = await table({ lines: new Map(), commenting });
  assert.equal(html.match(/aria-label="Comment on line \d+"/g).length, 4);
  assert.equal(html.match(/tabindex="0"/gi).length, 1);
  assert.ok(html.indexOf("new line") < html.indexOf("the form") && html.indexOf("the form") < html.indexOf("tail"));
});

const confirm = (values = {}, props = {}) =>
  render("MergeRequestMergeDialog", {
    project: "shop",
    detail: detail({ commits: [{ id: "1" }, { id: "2" }], ...values }),
    profile: null,
    onMerge() {},
    onClose() {},
    ...props,
  });

test("the confirmation names the project, both branches, the commits and what gets deployed", async () => {
  const html = await confirm();
  assert.match(html, /Merge !11 into staging\?/);
  for (const text of ["shop", "Request 11", "feature/login", "2 commits"]) assert.ok(html.includes(text), text);
  assert.match(html, /is-warning[^>]*>.*staging is the staging branch/s);
  assert.match(html, /<input type="checkbox"\/>.*Delete feature\/login/s);
  assert.match(html, /data-autofocus="true"[^>]*>Cancel</);
  const quiet = await confirm({ request: request(11, { target_branch: "dev" }) });
  assert.doesNotMatch(quiet, /staging branch|development branch/);
});

test("the confirmation repeats the open risks and what the author already chose", async () => {
  const html = await confirm({
    request: request(11, { squash: true, force_remove_source_branch: true }),
    pipelines: [{ id: 1, status: "failed", sha: head, web_url: "" }],
    discussions: [{ id: "o", notes: [note(1)] }],
  });
  assert.match(html, /The pipeline failed/);
  assert.match(html, /1 discussion is still unresolved/);
  assert.match(html, /Nobody has approved/);
  assert.match(html, /squashed into one/);
  assert.match(html, /GitLab will delete feature\/login/);
  assert.doesNotMatch(html, /type="checkbox"/);
});
