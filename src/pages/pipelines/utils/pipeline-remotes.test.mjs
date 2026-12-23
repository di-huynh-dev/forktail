import { test } from "node:test";
import assert from "node:assert/strict";
import { choosePipelineRemote, unifyRemotes } from "./pipeline-remotes.ts";

const gitlab = (name, instance = "https://gitlab.example/") => ({
  name,
  host: "gitlab.example",
  project: `acme/${name}`,
  instance,
});
const github = (name, instance = "https://github.com/") => ({
  name,
  host: "github.com",
  project: `acme/${name}`,
  instance,
});
const pick = (remote) => remote && `${remote.provider}:${remote.name}`;

test("a remote without a known server is listed only after it was linked to one", () => {
  assert.deepEqual(unifyRemotes({ gitlab: [gitlab("origin", null)], github: [] }, {}), []);
  const linked = unifyRemotes(
    { gitlab: [gitlab("origin", null)], github: [] },
    { gitlab: { bindings: { origin: "https://git.acme.example/" } } },
  );
  assert.equal(linked[0].instance, "https://git.acme.example/");
});

test("the remote picked in the Pipelines panel wins, then the saved ones, then origin, then the only one", () => {
  const remotes = unifyRemotes({ gitlab: [gitlab("origin"), gitlab("mirror")], github: [github("public")] }, {});
  const saved = { github: { remote: "public", bindings: {} }, gitlab: { remote: "mirror", bindings: {} } };
  assert.equal(pick(choosePipelineRemote(remotes, {}, null)), "gitlab:origin");
  assert.equal(pick(choosePipelineRemote(remotes, { gitlab: saved.gitlab }, null)), "gitlab:mirror");
  assert.equal(pick(choosePipelineRemote(remotes, saved, null)), "github:public");
  assert.equal(pick(choosePipelineRemote(remotes, saved, { provider: "gitlab", remote: "origin" })), "gitlab:origin");
  assert.equal(pick(choosePipelineRemote(remotes, saved, { provider: "gitlab", remote: "gone" })), "github:public");
});

test("several remotes without an origin are not guessed", () => {
  const two = unifyRemotes({ gitlab: [gitlab("one"), gitlab("two")], github: [] }, {});
  assert.equal(choosePipelineRemote(two, {}, null), undefined);
  assert.equal(pick(choosePipelineRemote(two.slice(0, 1), {}, null)), "gitlab:one");
  assert.equal(choosePipelineRemote([], {}, null), undefined);
});
