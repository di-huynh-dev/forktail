import { after, test } from "node:test";
import assert from "node:assert/strict";
import { createTestServer } from "../../test/vite-server.mjs";

const server = await createTestServer();
after(() => server.close());
const { wordingKey, wordingOf, wordingOfRemotes } = await server.ssrLoadModule("/src/core/hosting/wording.tsx");
const { catalogs } = await server.ssrLoadModule("/src/core/i18n/i18n.tsx");

const namesGitLab = /gitlab|\bglab\b|merge request|\bMRs?\b|pipeline|!\{iid\}/i;
const never = ["mergeRequests.unapproved"];
const texts = (key) => Object.values(catalogs).map((catalog) => catalog[key]);
const reviewKeys = Object.keys(catalogs.en).filter(
  (key) => key.startsWith("mergeRequests.") && !key.endsWith("_one") && !never.includes(key),
);

test("a GitHub review never speaks of GitLab, merge requests or !numbers", () => {
  const wrong = reviewKeys.filter((key) => texts(wordingKey("github", key)).some((text) => namesGitLab.test(text)));
  assert.deepEqual(wrong, []);
  assert.equal(wordingKey("github", "pipelines.openInGitlab"), "pipelines.openInGithub");
});

test("texts that name no server stay shared, and GitLab keeps its own", () => {
  assert.equal(wordingKey("github", "mergeRequests.approve"), "mergeRequests.approve");
  for (const key of reviewKeys) assert.equal(wordingKey("gitlab", key), key);
});

test("every GitHub or shared wording exists in both languages", () => {
  for (const key of Object.keys(catalogs.en).filter((name) => /^(pull|review)Requests\./.test(name)))
    if (!key.endsWith("_one")) assert.equal(typeof catalogs.vi[key], "string", key);
});

test("every answer a review can get has GitHub wording", () => {
  const gitlabOnly = /\.(glab_\w+|workflow_rules|invalid_variables)$/;
  const missing = Object.keys(catalogs.en).filter(
    (key) => key.startsWith("gitlab.error.") && !gitlabOnly.test(key) && wordingKey("github", key) === key,
  );
  assert.deepEqual(missing, []);
});

test("a page over both servers uses neutral wording, one server its own", () => {
  const preferences = (gitlab, github) => ({
    gitlab: { connections: gitlab, repositories: {} },
    github: { connections: github, repositories: {} },
  });
  const account = [{ instance: "https://host.example/", username: "me", name: "Me" }];
  assert.equal(wordingOf(preferences(account, [])), "gitlab");
  assert.equal(wordingOf(preferences([], account)), "github");
  assert.equal(wordingOf(preferences(account, account)), "both");
  assert.equal(wordingOf(preferences([], [])), "both");
  assert.equal(wordingKey("both", "mergeRequests.title"), "reviewRequests.title");
  assert.equal(wordingKey("both", "mergeRequests.promoteHint"), "reviewRequests.promoteHint");
  assert.equal(wordingKey("both", "mergeRequests.updated"), "mergeRequests.updated");
});

test("a repository is worded for the server of its remotes, and neutrally when that is unknown", () => {
  const remote = (provider, host, instance = `https://${host}/`) => ({ provider, host, instance });
  const onGitHub = remote("github", "github.com");
  const onGitLab = remote("gitlab", "git.acme.example");
  assert.equal(wordingOfRemotes([onGitHub]), "github");
  assert.equal(wordingOfRemotes([onGitLab, remote("gitlab", "gitlab.com")]), "gitlab");
  assert.equal(wordingOfRemotes([onGitHub, onGitLab]), "both");
  assert.equal(wordingOfRemotes([]), "both");
  const unknown = (host) => remote("gitlab", host, null);
  assert.equal(wordingOfRemotes([unknown("git.acme.example")]), "both");
  assert.equal(wordingOfRemotes([unknown("git.acme.example"), onGitHub]), "github");
  assert.equal(wordingOfRemotes([unknown("gitlab.acme.example")]), "gitlab");
  assert.equal(wordingOfRemotes([unknown("github.acme.example")]), "github");
});
