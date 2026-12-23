import test from "node:test";
import assert from "node:assert/strict";
import { nextAfterPush, pushPlace } from "./pushed.ts";

const instance = "https://git.acme.test:8443/gitlab/";
const connected = { connections: [{ instance, username: "ann", name: "Ann" }], repositories: {} };
const none = { connections: [], repositories: {} };
const remotes = [
  {
    name: "origin",
    host: "git.acme.test",
    project: "gitlab/team/sub/shop",
    instance,
    origin: "https://git.acme.test:8443",
  },
  { name: "mine", host: "github.com", project: "ann/shop", instance: null, origin: null },
  { name: "other", host: "gitlab.other.test", project: "x/y", instance: null, origin: null },
  { name: "usb", host: "backup", project: "x/y", instance: null, origin: null },
];
const place = pushPlace("/a", remotes, connected, "origin", "review/login");

test("the remote that received the push decides where to go, not the default one", () => {
  assert.deepEqual(place, {
    kind: "gitlab",
    target: { path: "/a", remote: "origin", instance },
    project: "gitlab/team/sub/shop",
    url: "https://git.acme.test:8443/gitlab/team/sub/shop",
    main: true,
  });
  const upstream = { ...remotes[0], name: "upstream" };
  assert.equal(pushPlace("/a", [...remotes, upstream], connected, "upstream", "x").main, false);
  assert.deepEqual(pushPlace("/a", remotes, connected, "mine", "fix/a#1"), {
    kind: "github",
    url: "https://github.com/ann/shop/pull/new/fix/a%231",
  });
  assert.deepEqual(pushPlace("/a", remotes, connected, "other", "x"), { kind: "connect" });
  assert.equal(pushPlace("/a", remotes, connected, "usb", "x"), null);
  assert.equal(pushPlace("/a", remotes, connected, "gone", "x"), null);
  assert.equal(pushPlace("/a", [{ ...remotes[0], host: "gitlab.com" }], none, "origin", "x").kind, "connect");
});

const request = (iid, target_branch) => ({ iid, target_branch, source_project_id: 1, target_project_id: 1 });
const found = (requests, more = {}) => ({ projectUrl: place.url, default: false, fork: false, requests, ...more });
const next = (answer, environment = false) => nextAfterPush(place.url, answer, "review/login", environment);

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
  assert.deepEqual(nextAfterPush(null, null, "x", false), { kind: "none" });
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
