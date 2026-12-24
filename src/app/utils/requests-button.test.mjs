import test from "node:test";
import assert from "node:assert/strict";
import { requestsButton } from "./requests-button.ts";

const origin = (instance) => ({
  provider: "github",
  name: "origin",
  host: "github.com",
  project: "acme/shop",
  instance,
});
const target = { provider: "github", path: "/work/shop", remote: "origin", instance: "https://github.com/" };

test("a GitLab repository keeps its own list, with or without an account", () => {
  assert.equal(requestsButton({ wording: "gitlab", target: { ...target, provider: "gitlab" }, remotes: [] }), "dialog");
  assert.equal(requestsButton({ wording: "gitlab", target: null, remotes: [] }), "dialog");
});

test("a connected GitHub repository opens the review page", () => {
  assert.equal(requestsButton({ wording: "github", target, remotes: [origin(target.instance)] }), "page");
});

test("a repository that is still being read never asks for an account it may already have", () => {
  assert.equal(requestsButton({ wording: "github", target: null, remotes: null }), "page");
});

test("without an account or a remote the button says what is missing", () => {
  assert.equal(requestsButton({ wording: "github", target: null, remotes: [origin(target.instance)] }), "connect");
  assert.equal(requestsButton({ wording: "both", target: null, remotes: [origin(null)] }), "connect");
  assert.equal(requestsButton({ wording: "both", target: null, remotes: [] }), "noRemote");
});
