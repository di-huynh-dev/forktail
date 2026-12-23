import test from "node:test";
import assert from "node:assert/strict";
import { projectUrl, resolveLink, trustedUrl } from "./web-url.ts";

const instance = "https://git.acme.test:8443/gitlab/";
const project = "https://git.acme.test:8443/gitlab/team/sub/shop";

test("only addresses below the connected instance are trusted", () => {
  assert.equal(trustedUrl(`${project}/-/merge_requests/4`, instance), `${project}/-/merge_requests/4`);
  for (const url of [
    "http://git.acme.test:8443/gitlab/team/shop",
    "https://git.acme.test/gitlab/team/shop",
    "https://git.acme.test:8443/other/shop",
    "https://git.acme.test:8443/gitlab-evil/shop",
    "https://user:secret@git.acme.test:8443/gitlab/team/shop",
    "https://gitlab.com/team/shop",
    "javascript:alert(1)",
    "file:///etc/hosts",
    "not a link",
  ])
    assert.equal(trustedUrl(url, instance), null, url);
  assert.equal(trustedUrl("https://git.acme.test/gitlab-evil/x", "https://git.acme.test/gitlab"), null);
});

test("a project page keeps the port, the URL prefix and nested groups", () => {
  assert.equal(
    projectUrl({ project: "gitlab/team/sub/shop", origin: "https://git.acme.test:8443" }, instance),
    project,
  );
  assert.equal(projectUrl({ project: "team/sub/shop", origin: null }, instance), project);
  assert.equal(projectUrl({ project: "gitlab/shop", origin: null }, instance), `${instance}gitlab/shop`);
  assert.equal(projectUrl({ project: "other/shop", origin: "https://git.acme.test:8443" }, instance), null);
  assert.equal(projectUrl({ project: "team/../admin", origin: null }, instance), null);
  assert.equal(projectUrl({ project: "team/shop", origin: null }, null), null);
});

test("a missing address is rebuilt from the project and the page", () => {
  assert.deepEqual(resolveLink({ url: null, instance, project, page: "-/merge_requests/42" }), {
    url: `${project}/-/merge_requests/42`,
    project,
    problem: null,
  });
  assert.equal(
    resolveLink({ url: `${project}/-/merge_requests/7`, instance, project, page: "-/merge_requests/42" }).url,
    `${project}/-/merge_requests/7`,
  );
});

test("an address that can't be opened says why and never falls back to another host", () => {
  const problem = (link) => {
    const { url, problem } = resolveLink(link);
    assert.equal(url, null);
    return problem;
  };
  assert.equal(problem({ url: "https://evil.test/x", instance, project, page: "-/merge_requests/42" }), "untrusted");
  assert.equal(problem({ url: null, instance, project }), "missing");
  assert.equal(problem({ url: null, instance, project: null, page: "-/pipelines/3" }), "project");
  assert.equal(problem({ url: `${project}/x`, instance: null, project }), "instance");
  assert.equal(resolveLink({ url: "https://evil.test/x", instance, project: "https://evil.test/p" }).project, null);
});
