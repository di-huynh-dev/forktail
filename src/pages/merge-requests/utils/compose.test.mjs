import { after, test } from "node:test";
import assert from "node:assert/strict";
import { createTestServer } from "../../../test/vite-server.mjs";

const server = await createTestServer();
after(() => server.close());
const compose = await server.ssrLoadModule("/src/pages/merge-requests/utils/compose.ts");

const branch = (name, values = {}) => ({ name, sha: `${name}-sha`, default: false, protected: false, ...values });
const commit = (title) => ({ id: title, title, author_name: "Alice", created_at: "2026-12-20T08:00:00Z" });
const file = (path, values = {}) => ({
  path,
  originalPath: null,
  status: "modified",
  added: 1,
  removed: 0,
  binary: false,
  limited: false,
  patch: "@@ -1 +1 @@\n+x\n",
  ...values,
});
const comparison = (values = {}) => ({
  base: "b",
  commits: [commit("feat: add login")],
  targetOnly: [],
  files: [file("src/a.ts")],
  partial: false,
  identical: false,
  ...values,
});
const preview = (values = {}) => ({
  project: { id: 1, name: "shop", path_with_namespace: "acme/shop", web_url: "https://gitlab.example/acme/shop" },
  source: branch("feature/login"),
  target: branch("dev"),
  existing: [],
  comparison: comparison(),
  comparisonError: null,
  pipeline: null,
  ...values,
});

test("the target follows the project's own flow and falls back to a default that has to be checked", () => {
  const all = ["main", "dev", "staging", "feature/login"].map((name) => branch(name, { default: name === "main" }));
  const target = (profile, source, branches = all) => compose.suggestTarget(profile, branches, source);
  assert.deepEqual(target(null, "feature/login"), { branch: "dev", confirm: false });
  assert.deepEqual(target(null, "dev"), { branch: "staging", confirm: false });
  assert.deepEqual(target(null, "staging"), { branch: "main", confirm: false });
  assert.equal(target(null, "main"), null);
  assert.deepEqual(target({ development: "staging" }, "feature/login"), { branch: "staging", confirm: false });
  const plain = [branch("trunk", { default: true }), branch("feature/login")];
  assert.deepEqual(target(null, "feature/login", plain), { branch: "trunk", confirm: true });
  assert.equal(target(null, "trunk", plain), null);
  assert.equal(target(null, "feature/login", [branch("feature/login")]), null);
});

test("the title comes from the only commit, the pair of environments or the branch name", () => {
  const title = (source, titles, profile = null) => compose.suggestTitle(source, "dev", titles.map(commit), profile);
  assert.equal(title("feature/login", ["feat: add login"]), "feat: add login");
  assert.equal(title("feature/login-form_v2", ["a", "b"]), "Login form v2");
  assert.equal(compose.suggestTitle("dev", "staging", [commit("a")], null), "Merge dev into staging");
});

test("the description lists the commits and leaves testing open", () => {
  const text = compose.describeCommits([commit("feat: a"), commit("fix: b")]);
  assert.match(text, /## Summary\n\n- feat: a\n- fix: b\n\n## Testing\n\n- \[ \] /);
  assert.doesNotMatch(text, /\[x\]/i);
  const many = compose.describeCommits(Array.from({ length: 53 }, (_, index) => commit(`c${index}`)));
  assert.match(many, /- c49\n- … and 3 more commits\n/);
});

test("risky files are grouped by path and never by their content", () => {
  const secret = "@@ -1 +1 @@\n-APP_VERSION=1.0\n+APP_VERSION=1.1\n+KEY=super-secret\n";
  const groups = compose.riskGroups(
    [
      file("api/.env.production", { patch: secret }),
      file("db/migrations/001_users.sql"),
      file("package-lock.json"),
      file(".gitlab-ci.yml"),
      file("package.json", { patch: '@@ -1 +1 @@\n-  "version": "1.0.0",\n+  "version": "1.1.0",\n' }),
      file("src/environment.ts"),
      file("src/a.ts"),
    ],
    ["APP_VERSION"],
  );
  assert.deepEqual(groups, [
    { group: "env", paths: ["api/.env.production"] },
    { group: "migrations", paths: ["db/migrations/001_users.sql"] },
    { group: "lockfiles", paths: ["package-lock.json"] },
    { group: "ci", paths: [".gitlab-ci.yml"] },
    { group: "version", paths: ["api/.env.production", "package.json"] },
  ]);
  assert.doesNotMatch(JSON.stringify(groups), /secret/);
});

test("cherry-pick projects never get all of development proposed for staging", () => {
  const profile = { stagingMode: "pick" };
  assert.equal(compose.isPickedPair(profile, "dev", "staging"), true);
  assert.equal(compose.isPickedPair(profile, "release/1.2", "staging"), false);
  assert.equal(compose.isPickedPair(profile, "staging", "main"), false);
  assert.equal(compose.isPickedPair(null, "dev", "staging"), false);
});

test("creating is possible only with a complete and reviewed comparison", () => {
  const block = (values) =>
    compose.composeBlock({
      source: "feature/login",
      target: "dev",
      profile: null,
      preview: preview(),
      local: null,
      useServer: false,
      title: "Add login",
      ...values,
    });
  assert.equal(block({}), null);
  assert.equal(block({ source: null }), "chooseSource");
  assert.equal(block({ target: null }), "chooseTarget");
  assert.equal(block({ target: "feature/login" }), "sameBranch");
  assert.equal(block({ profile: { stagingMode: "pick" }, source: "dev", target: "staging" }), "pick");
  assert.equal(block({ preview: null }), "loading");
  assert.equal(block({ preview: preview({ existing: [{ iid: 7 }] }) }), "existing");
  assert.equal(block({ preview: preview({ comparison: null, comparisonError: { code: "server" } }) }), "unavailable");
  assert.equal(block({ preview: preview({ comparison: comparison({ identical: true }) }) }), "identical");
  assert.equal(block({ preview: preview({ comparison: comparison({ files: [], partial: true }) }) }), "unavailable");
  assert.equal(block({ title: "  " }), "title");
  const diverged = { name: "feature/login", remoteBranch: "feature/login", ahead: 1, behind: 2 };
  assert.equal(block({ local: diverged }), "diverged");
  assert.equal(block({ local: { ...diverged, behind: null } }), "diverged");
  assert.equal(block({ local: diverged, useServer: true }), null);
  assert.equal(block({ local: { ...diverged, behind: 0 } }), null);
});

test("warnings name what a reviewer has to look at without blocking", () => {
  const keys = (values, profile = null, local = null) =>
    compose
      .composeWarnings(preview(values), profile, local)
      .map(({ key }) => key.replace("mergeRequests.compose.warning.", ""));
  assert.deepEqual(keys({}), []);
  assert.deepEqual(keys({ comparison: comparison({ targetOnly: [commit("hotfix")], partial: true }) }), [
    "targetOnly",
    "partial",
  ]);
  assert.deepEqual(keys({ target: branch("dev", { protected: true }), pipeline: { status: "failed" } }), [
    "protected",
    "pipelineFailed",
  ]);
  assert.deepEqual(keys({ comparison: comparison({ files: [file(".env")] }) }), ["risk.env"]);
  assert.deepEqual(keys({}, null, { name: "a", remoteBranch: "a", ahead: 2, behind: 0 }), ["unpushed"]);
});

test("line totals stay unknown when a file could not be counted", () => {
  assert.deepEqual(compose.lineTotals([file("a"), file("b", { added: 4, removed: 2 })]), { added: 5, removed: 2 });
  assert.equal(compose.lineTotals([file("a"), file("b", { added: null, removed: null, limited: true })]), null);
  assert.deepEqual(compose.lineTotals([file("a"), file("b", { added: null, removed: null, binary: true })]), {
    added: 1,
    removed: 0,
  });
});

test("the compare page is only linked on the project's own instance", () => {
  const gitlab = { provider: "gitlab", instance: "https://gitlab.example/" };
  assert.equal(
    compose.compareUrl(preview(), gitlab),
    "https://gitlab.example/acme/shop/-/compare/dev...feature%2Flogin",
  );
  assert.equal(compose.compareUrl(preview(), { ...gitlab, instance: "https://other.example/" }), null);
  const onGitHub = preview({ project: { ...preview().project, web_url: "https://github.com/acme/shop" } });
  assert.equal(
    compose.compareUrl(onGitHub, { provider: "github", instance: "https://github.com/" }),
    "https://github.com/acme/shop/compare/dev...feature/login",
  );
});

test("a created request opens in the app only when the inbox shows the same project", () => {
  const target = { path: "/work/shop", remote: "origin", instance: "https://gitlab.example/tools/" };
  const project = { clones: ["/work/shop"], project: "tools/acme/shop", target };
  const open = { target, project: "acme/shop", request: { iid: 7 } };
  assert.equal(compose.opensInApp([project], open), true);
  assert.equal(compose.opensInApp([{ ...project, project: "acme/other" }], open), false);
  assert.equal(compose.opensInApp([{ ...project, project: "forks-acme/shop" }], open), false);
  assert.equal(compose.opensInApp([{ ...project, project: "tools/Acme/Shop" }], open), true);
  assert.equal(
    compose.opensInApp([{ ...project, target: { ...target, instance: "https://gitlab.com/" } }], open),
    false,
  );
});
