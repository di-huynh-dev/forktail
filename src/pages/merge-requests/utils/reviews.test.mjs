import test from "node:test";
import assert from "node:assert/strict";
import { reviewsOf } from "./reviews.ts";

const request = (iid, values = {}) => ({
  iid,
  title: `Request ${iid}`,
  author: { username: "alice" },
  target_branch: "dev",
  draft: false,
  created_at: "2026-12-20T08:00:00Z",
  ...values,
});
const project = (path, requests, values = {}) => ({
  path,
  name: path.split("/").pop(),
  clones: [path],
  project: `acme/${path.split("/").pop()}`,
  username: "me",
  target: { provider: "gitlab", path, remote: "origin", instance: "https://gitlab.example/" },
  requests,
  error: null,
  ...values,
});
const iids = (reviews) => reviews.entries.map(({ request }) => request.iid);

test("each repository gets the requests waiting for the connected account", () => {
  const reviews = reviewsOf(
    [
      project("/work/shop", [request(1), request(2, { draft: true }), request(3, { author: { username: "me" } })]),
      project("/work/panel", []),
    ],
    ["/work/shop", "/work/panel"],
    {},
  );
  assert.deepEqual(iids(reviews["/work/shop"]), [1]);
  assert.deepEqual(iids(reviews["/work/panel"]), []);
});

test("two clones of one project show the same requests", () => {
  const reviews = reviewsOf(
    [project("/work/shop", [request(1)], { clones: ["/work/shop", "/work/shop-2"] })],
    ["/work/shop", "/work/shop-2"],
    {},
  );
  assert.deepEqual([iids(reviews["/work/shop"]), iids(reviews["/work/shop-2"])], [[1], [1]]);
});

test("not read yet, no GitLab project and an error are told apart", () => {
  const paths = ["/work/shop", "/work/local"];
  assert.deepEqual(reviewsOf(null, paths, {}), {});
  const reviews = reviewsOf([project("/work/shop", null, { error: { code: "network" } })], paths, {});
  assert.equal(reviews["/work/local"], null);
  assert.deepEqual(reviews["/work/shop"], { provider: "gitlab", entries: null, error: "gitlab.error.network" });
  assert.deepEqual(reviewsOf([project("/work/shop", null)], paths, {})["/work/shop"], {
    provider: "gitlab",
    entries: null,
    error: null,
  });
  const github = project("/work/shop", null, { error: { code: "gh_auth" } });
  github.target.provider = "github";
  assert.deepEqual(reviewsOf([github], paths, {})["/work/shop"], {
    provider: "github",
    entries: null,
    error: "github.error.gh_auth",
  });
});
