import { test } from "node:test";
import assert from "node:assert/strict";
import { chooseRemote, hostTargetOf, listRemotes, unifyRemotes } from "./remotes.ts";

const gitlab = (name, instance = "https://gitlab.example/") => ({
  name,
  host: "gitlab.example",
  project: `acme/${name}`,
  instance,
  origin: null,
});
const github = (name, instance = "https://github.com/") => ({
  name,
  host: "github.com",
  project: `acme/${name}`,
  instance,
  origin: null,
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
  assert.equal(pick(chooseRemote(remotes, {}, null)), "gitlab:origin");
  assert.equal(pick(chooseRemote(remotes, { gitlab: saved.gitlab }, null)), "gitlab:mirror");
  assert.equal(pick(chooseRemote(remotes, saved, null)), "github:public");
  assert.equal(pick(chooseRemote(remotes, saved, { provider: "gitlab", remote: "origin" })), "gitlab:origin");
  assert.equal(pick(chooseRemote(remotes, saved, { provider: "gitlab", remote: "gone" })), "github:public");
});

test("several remotes without an origin are not guessed", () => {
  const two = unifyRemotes({ gitlab: [gitlab("one"), gitlab("two")], github: [] }, {});
  assert.equal(chooseRemote(two, {}, null), undefined);
  assert.equal(pick(chooseRemote(two.slice(0, 1), {}, null)), "gitlab:one");
  assert.equal(chooseRemote([], {}, null), undefined);
});

const account = (instance) => ({ instance, username: "me", name: "Me" });
const accounts = ({ gitlab = [], github = [], saved = {} } = {}) => ({
  gitlab: { connections: gitlab.map(account), repositories: { "/work/shop": saved.gitlab ?? { bindings: {} } } },
  github: { connections: github.map(account), repositories: { "/work/shop": saved.github ?? { bindings: {} } } },
});
const gitlabServer = "https://gitlab.example/";
const githubServer = "https://github.com/";
const targetIn = (remotes, preferences, choice) => hostTargetOf("/work/shop", remotes, preferences, choice);

test("the review target follows the connected remote and says which kind of server it is on", () => {
  const onGitHub = { gitlab: [{ ...github("origin"), instance: null }], github: [github("origin")] };
  assert.deepEqual(targetIn(onGitHub, accounts({ github: [githubServer] })), {
    remote: { provider: "github", ...github("origin") },
    connection: account(githubServer),
    target: { provider: "github", path: "/work/shop", remote: "origin", instance: githubServer },
  });
  const onGitLab = { gitlab: [gitlab("origin")], github: [{ ...gitlab("origin"), instance: null }] };
  assert.deepEqual(targetIn(onGitLab, accounts({ gitlab: [gitlabServer] })).target, {
    provider: "gitlab",
    path: "/work/shop",
    remote: "origin",
    instance: gitlabServer,
  });
});

test("a connected GitLab remote keeps working next to a GitHub origin that is not connected", () => {
  const remotes = {
    gitlab: [{ ...github("origin"), instance: null }, gitlab("company")],
    github: [github("origin")],
  };
  assert.equal(targetIn(remotes, accounts({ gitlab: [gitlabServer] })).target.remote, "company");
  const nothing = targetIn(remotes, accounts());
  assert.deepEqual(
    [nothing.remote.provider, nothing.remote.name, nothing.connection, nothing.target],
    ["github", "origin", null, null],
  );
});

test("with both servers connected the choice made in Pipelines decides", () => {
  const remotes = { gitlab: [gitlab("origin"), { ...github("mirror"), instance: null }], github: [github("mirror")] };
  const both = accounts({ gitlab: [gitlabServer], github: [githubServer] });
  assert.equal(targetIn(remotes, both).target.provider, "gitlab");
  const picked = { provider: "github", remote: "mirror" };
  assert.equal(targetIn(remotes, both, { picked }).target.provider, "github");
});

test("a named remote is taken as it is, even when nothing is known about its server", () => {
  const unknown = { name: "company", host: "git.acme.example", project: "acme/shop", instance: null, origin: null };
  const remotes = { gitlab: [{ ...github("origin"), instance: null }, unknown], github: [github("origin")] };
  const preferences = accounts({ github: [githubServer] });
  const named = targetIn(remotes, preferences, { name: "company" });
  assert.deepEqual(named, { remote: { provider: "gitlab", ...unknown }, connection: null, target: null });
  assert.equal(targetIn(remotes, preferences, { name: "origin" }).target.provider, "github");
  assert.equal(targetIn(remotes, preferences, { name: "gone" }).remote, undefined);
  const linked = accounts({
    gitlab: [gitlabServer],
    saved: { gitlab: { bindings: { company: gitlabServer } } },
  });
  assert.equal(targetIn(remotes, linked, { name: "company" }).target.instance, gitlabServer);
});

test("each remote is offered once, in Git's order, as the server that is known for it", () => {
  const unknown = { name: "company", host: "git.acme.example", project: "acme/shop", instance: null, origin: null };
  const elsewhere = (remote) => ({ ...remote, instance: null });
  const remotes = {
    gitlab: [elsewhere(github("origin")), unknown, gitlab("mirror")],
    github: [github("origin"), unknown, elsewhere(gitlab("mirror"))],
  };
  const listed = listRemotes("/work/shop", remotes, accounts());
  assert.deepEqual(
    listed.map(({ provider, name, instance }) => [provider, name, instance]),
    [
      ["github", "origin", githubServer],
      ["gitlab", "company", null],
      ["gitlab", "mirror", gitlabServer],
    ],
  );
});
