import { after, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createTestServer } from "../../test/vite-server.mjs";

const saved = new Map();
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: { getItem: (key) => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value) },
});

const server = await createTestServer();
after(() => server.close());
const { useRequestComposer } = await server.ssrLoadModule("/src/app/hooks/use-request-composer.ts");
const { I18nProvider } = await server.ssrLoadModule("/src/core/i18n/i18n.tsx");
const { shownToasts } = await server.ssrLoadModule("/src/core/components/feedback/Toasts.tsx");
const { updateGitHubPreferences } = await server.ssrLoadModule("/src/core/github/github-preferences.ts");
const { updateGitLabPreferences } = await server.ssrLoadModule("/src/core/gitlab/gitlab-preferences.ts");

const origin = (host, project, instance) => ({ name: "origin", host, project, instance, origin: `https://${host}` });
const onGitHub = {
  gitlab: [origin("github.com", "acme/shop", null)],
  github: [origin("github.com", "acme/shop", "https://github.com/")],
};
const request = (iid, values = {}) => ({
  iid,
  title: `Request ${iid}`,
  source_branch: "feature/login",
  target_branch: "main",
  source_project_id: 1,
  target_project_id: 1,
  web_url: `https://github.com/acme/shop/pull/${iid}`,
  ...values,
});
const connect = (update, instances) =>
  update((value) => ({
    ...value,
    connections: instances.map((instance) => ({ instance, name: "Me", username: "me" })),
  }));

let remotes, pushed, called;
Object.defineProperty(globalThis, "window", {
  configurable: true,
  value: {
    setTimeout: () => 0,
    clearTimeout() {},
    __TAURI_INTERNALS__: {
      async invoke(command, args) {
        called.push([command, args]);
        if (command === "gitlab_remotes") return remotes.gitlab;
        if (command === "github_remotes") return remotes.github;
        if (command.endsWith("_pushed_branch") && pushed) return pushed;
        throw { code: "network" };
      },
    },
  },
});
beforeEach(() => {
  remotes = onGitHub;
  pushed = { projectUrl: "https://github.com/acme/shop", default: false, fork: false, requests: [] };
  called = [];
  connect(updateGitHubPreferences, ["https://github.com/"]);
  connect(updateGitLabPreferences, []);
});

function composer(values = {}) {
  let current;
  const did = [];
  const note =
    (name) =>
    (...args) =>
      void did.push([name, ...args]);
  const Probe = () => {
    current = useRequestComposer({
      setComposing: note("compose"),
      inbox: { projects: [], refresh: note("refresh") },
      profiles: {},
      onShow: note("show"),
      onOpenUrl: note("browser"),
      onConnect: note("connect"),
      ...values,
    });
    return null;
  };
  renderToStaticMarkup(createElement(I18nProvider, { initialLanguage: "en" }, createElement(Probe)));
  return { ...current, did };
}
async function push(branch = "feature/login", values = {}) {
  const composing = composer(values);
  await composing.afterPush("/work/shop", { text: "Pushed", remote: "origin", branch, changed: true });
  const { translate } = await server.ssrLoadModule("/src/core/i18n/i18n.tsx");
  const { text, action } = shownToasts().at(-1);
  return { text, label: action && translate("en", action.label), run: action?.run, did: composing.did };
}
const onServer = { provider: "github", path: "/work/shop", remote: "origin", instance: "https://github.com/" };

test("a pushed branch offers its open pull request on a GitHub repository", async () => {
  pushed.requests = [request(7)];
  const { label, run, did } = await push();
  assert.equal(label, "View PR #7 → main");
  run();
  assert.deepEqual(did.at(-1), ["browser", "https://github.com/acme/shop/pull/7", onServer]);
  assert.deepEqual(
    called.filter(([command]) => /pushed_branch|request/.test(command)),
    [["github_pushed_branch", { target: onServer, sourceBranch: "feature/login" }]],
  );
});

test("a pull request the inbox shows opens in the app", async () => {
  pushed.requests = [request(7)];
  const shown = { clones: ["/work/shop"], project: "acme/shop", target: onServer };
  const { run, did } = await push("feature/login", { inbox: { projects: [shown], refresh() {} } });
  run();
  assert.equal(did.at(-1)[0], "show");
  assert.equal(did.at(-1)[1].iid, 7);
});

test("a pushed GitHub branch without a pull request offers to create one", async () => {
  const { label, run, did } = await push();
  assert.equal(label, "Create PR");
  run();
  assert.deepEqual(did, [["compose", { path: "/work/shop", remote: "origin", source: "feature/login" }]]);
});

test("a check that failed says so and leads to GitHub", async () => {
  pushed = null;
  const { text, label, run, did } = await push();
  assert.equal(text, "Pushed. Could not check for open pull requests.");
  assert.equal(label, "Open on GitHub");
  run();
  assert.equal(did[0][0], "browser");
  assert.match(did[0][1], /^https:\/\/github\.com\/acme\/shop\/pulls\?q=/);
  assert.deepEqual(did[0][2], onServer);
});

test("a GitLab server without an account offers to connect GitLab", async () => {
  const here = origin("gitlab.example", "acme/shop", null);
  remotes = { gitlab: [here], github: [here] };
  const { label, run, did } = await push();
  assert.equal(label, "Connect GitLab");
  run();
  assert.deepEqual(did, [["connect", "gitlab"]]);
});

test("a GitLab repository keeps its own words while GitHub is connected too", async () => {
  connect(updateGitLabPreferences, ["https://gitlab.example/"]);
  const here = origin("gitlab.example", "acme/shop", "https://gitlab.example/");
  remotes = { gitlab: [here], github: [{ ...here, instance: null }] };
  pushed.requests = [request(7), request(8, { target_branch: "staging" })];
  assert.equal((await push()).label, "Choose MR");
  pushed.requests = [request(7)];
  assert.equal((await push()).label, "View MR !7 → main");
});

test("a created pull request is announced with its number and a way to GitHub", () => {
  const { created, did } = composer();
  created({ target: onServer, project: "acme/shop", request: request(12), sha: "a".repeat(40) });
  const { text, action } = shownToasts().at(-1);
  assert.equal(text, "Pull request #12 created");
  assert.equal(action.label, "pipelines.openInGithub");
  action.run();
  assert.deepEqual(did, [
    ["compose", null],
    ["refresh"],
    ["browser", "https://github.com/acme/shop/pull/12", onServer],
  ]);
});
