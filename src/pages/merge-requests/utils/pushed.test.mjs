import test from "node:test";
import assert from "node:assert/strict";
import { nextAfterPush, pushPlace } from "./pushed.ts";

const instance = "https://git.acme.test:8443/gitlab/";
const githubServer = "https://github.com/";
const account = (server) => ({ instance: server, username: "ann", name: "Ann" });
const accounts = ({ gitlab = [], github = [] } = {}) => ({
  gitlab: { connections: gitlab.map(account), repositories: {} },
  github: { connections: github.map(account), repositories: {} },
});
const connected = accounts({ gitlab: [instance] });
const mine = { name: "mine", host: "github.com", project: "ann/shop", instance: null, origin: null };
const remotes = {
  gitlab: [
    {
      name: "origin",
      host: "git.acme.test",
      project: "gitlab/team/sub/shop",
      instance,
      origin: "https://git.acme.test:8443",
    },
    mine,
    { name: "other", host: "gitlab.other.test", project: "x/y", instance: null, origin: null },
    { name: "usb", host: "backup", project: "x/y", instance: null, origin: null },
  ],
  github: [{ ...mine, instance: githubServer }],
};
const placeOf = (remote, branch = "x", preferences = connected, found = remotes) =>
  pushPlace("/a", found, preferences, { remote, branch }, null);
const place = placeOf("origin", "review/login");

test("the remote that received the push decides where to go, not the default one", () => {
  assert.deepEqual(place, {
    kind: "server",
    target: { provider: "gitlab", path: "/a", remote: "origin", instance },
    project: "gitlab/team/sub/shop",
    url: "https://git.acme.test:8443/gitlab/team/sub/shop",
    main: true,
  });
  const upstream = { ...remotes.gitlab[0], name: "upstream" };
  const both = { ...remotes, gitlab: [...remotes.gitlab, upstream] };
  assert.equal(placeOf("upstream", "x", connected, both).main, false);
  assert.deepEqual(placeOf("other"), { kind: "connect" });
  assert.equal(placeOf("usb"), null);
  assert.equal(placeOf("gone"), null);
  const cloud = { gitlab: [{ ...remotes.gitlab[0], host: "gitlab.com" }], github: [] };
  assert.equal(placeOf("origin", "x", accounts(), cloud).kind, "connect");
});

test("GitHub is asked once it is connected, and opens in the browser until then", () => {
  assert.deepEqual(placeOf("mine", "fix/a#1"), {
    kind: "github",
    url: "https://github.com/ann/shop/pull/new/fix/a%231",
  });
  assert.deepEqual(placeOf("mine", "fix/a#1", accounts({ github: [githubServer] })), {
    kind: "server",
    target: { provider: "github", path: "/a", remote: "mine", instance: githubServer },
    project: "ann/shop",
    url: "https://github.com/ann/shop",
    main: true,
  });
});

const request = (iid, target_branch) => ({ iid, target_branch, source_project_id: 1, target_project_id: 1 });
const found = (requests, more = {}) => ({ projectUrl: place.url, default: false, fork: false, requests, ...more });
const next = (answer, environment = false) => nextAfterPush(place, answer, "review/login", environment);

test("nothing, one or several open requests lead to create, view or choose", () => {
  assert.deepEqual(next(found([])), { kind: "create" });
  const one = request(42, "dev");
  assert.deepEqual(next(found([one])), { kind: "view", request: one });
  const two = [one, request(43, "main")];
  assert.deepEqual(next(found(two)), { kind: "choose", requests: two });
});

test("a failed lookup never claims that there is no request", () => {
  assert.deepEqual(next(null), {
    kind: "web",
    unchecked: true,
    url: `${place.url}/-/merge_requests?state=opened&source_branch=review%2Flogin`,
  });
  assert.deepEqual(nextAfterPush({ ...place, url: null }, null, "x", false), { kind: "none" });
});

test("environment and default branches offer an open request but never a new one", () => {
  assert.deepEqual(next(found([]), true), { kind: "none" });
  assert.deepEqual(next(found([], { default: true })), { kind: "none" });
  assert.equal(next(found([request(1, "main")]), true).kind, "view");
  assert.deepEqual(next(null, true), { kind: "none" });
});

test("a fork without a request continues on the website, where the original project can be chosen", () => {
  assert.deepEqual(next(found([], { fork: true })), {
    kind: "web",
    unchecked: false,
    url: `${place.url}/-/merge_requests/new?merge_request%5Bsource_branch%5D=review%2Flogin`,
  });
});

test("the website pages of a GitHub push are GitHub's own", () => {
  const github = placeOf("mine", "review/login", accounts({ github: [githubServer] }));
  const after = (answer) => nextAfterPush(github, answer, "review/login", false);
  assert.deepEqual(after(null), {
    kind: "web",
    unchecked: true,
    url: "https://github.com/ann/shop/pulls?q=is%3Apr+is%3Aopen+head%3Areview%2Flogin",
  });
  assert.deepEqual(after(found([], { fork: true, projectUrl: github.url })), {
    kind: "web",
    unchecked: false,
    url: "https://github.com/ann/shop/pull/new/review/login",
  });
});
