import { after, test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createTestServer } from "./vite-server.mjs";
import { readFileSync, readdirSync } from "node:fs";

const server = await createTestServer();
after(() => server.close());

test("file actions use localized dialogs and a working-copy editor with explicit deletion warning", async () => {
  const { default: FileEditor, FileDialog } = await server.ssrLoadModule(
    "/src/pages/changes/components/FileEditor.tsx",
  );
  const { I18nProvider } = await server.ssrLoadModule("/src/core/i18n/i18n.tsx");
  const props = {
    repositoryPath: "/example/project",
    active: true,
    operation: { current: false },
    onBusyChange() {},
    onClose() {},
    onSaved() {},
    onDraft() {},
    onDeleted() {},
  };
  for (const language of ["vi", "en"]) {
    const render = (component, extra) =>
      renderToStaticMarkup(
        createElement(I18nProvider, { initialLanguage: language }, createElement(component, { ...props, ...extra })),
      );
    const create = render(FileEditor, { draft: { path: "new.txt", original: null } });
    assert.match(create, /<textarea[^>]*aria-label=/);
    assert.match(create, language === "vi" ? />Tạo file<\/button>/ : />Create file<\/button>/);
    assert.doesNotMatch(create, /class="primary" disabled/);
    const edit = render(FileEditor, { draft: { path: "file.txt", original: "existing\r\n" } });
    assert.match(edit, /class="primary" disabled/);
    const deletion = render(FileDialog, { request: { action: "delete", path: "untracked.txt" } });
    assert.match(deletion, /class="dialog-note is-danger"/);
    assert.match(deletion, /class="dialog-danger"/);
    assert.match(deletion, /type="button" autofocus=""/);
    assert.match(
      deletion,
      language === "vi" ? /Git không khôi phục được file chưa theo dõi/ : /Git cannot recover untracked files/,
    );
    assert.match(deletion, /value="untracked.txt"/);
  }
});

test("commit graph exposes branch menus on commits, leaving working directory and stashes separate", async () => {
  const { CommitGraph } = await server.ssrLoadModule("/src/pages/history/components/CommitGraph.tsx");
  const history = {
    commits: [
      { id: "a".repeat(40), parents: [], subject: "Historical commit", author: "Test", timestamp: 1780000000 },
      { id: "b".repeat(40), parents: ["a".repeat(40)], subject: "Saved stash", author: "Test", timestamp: 1780000001 },
    ],
    refs: [{ kind: "stash", name: "stash@{0}", target: "b".repeat(40), current: false }],
    wip: { parent: "a".repeat(40), staged: 1, unstaged: 0, untracked: 0, conflicts: 0, files: 1 },
    hasMore: false,
  };
  const html = renderToStaticMarkup(
    createElement(CommitGraph, { history, selected: null, onSelect() {}, onCreateBranch() {} }),
  );
  assert.match(html, /class="commit-subject commit-select"[^>]*aria-haspopup="menu"/);
  assert.doesNotMatch(html, /class="commit-subject commit-select wip-select"[^>]*aria-haspopup/);
  assert.equal((html.match(/class="commit-subject commit-select"[^>]*aria-haspopup="menu"/g) ?? []).length, 1);
});

test("clone destination name handles HTTPS, SSH, local paths and suffixes", async () => {
  const { cloneName } = await server.ssrLoadModule("/src/pages/repositories/utils/clone-helpers.ts");
  for (const url of [
    "https://example.test/team/project.git",
    "git@example.test:team/project.git",
    "ssh://git@example.test/team/project.git",
    "/tmp/project.git/",
    "https://example.test/project.git?token=opaque",
  ]) {
    assert.equal(cloneName(url), "project");
  }
  assert.equal(cloneName(""), "");
});

test("initialization reuses the destination form with a branch and no remote URL in both languages", async () => {
  const { default: CloneForm } = await server.ssrLoadModule("/src/pages/repositories/components/CloneForm.tsx");
  const { default: App } = await server.ssrLoadModule("/src/app/App.tsx");
  const { I18nProvider, localizeMessage } = await server.ssrLoadModule("/src/core/i18n/i18n.tsx");
  for (const language of ["vi", "en"]) {
    const props = { desktop: true, busy: false, onBusyChange() {}, onOpen() {} };
    const render = (extra) =>
      renderToStaticMarkup(
        createElement(I18nProvider, { initialLanguage: language }, createElement(CloneForm, { ...props, ...extra })),
      );
    const init = render({ mode: "init" });
    assert.match(init, /id="clone-parent"/);
    assert.match(init, /id="clone-name"/);
    assert.match(init, /id="init-branch"[^>]*value="main"/);
    assert.doesNotMatch(init, /id="clone-url"/);
    assert.match(init, language === "vi" ? /Tạo repository/ : /Create repository/);
    assert.match(init, language === "vi" ? /Không có commit ban đầu hay file nào/ : /No initial commit or files/);
    assert.match(render({ mode: "init", busy: true }), /aria-busy="true"[^]*<fieldset disabled=""/);
    assert.match(render({ mode: "init", desktop: false }), /<fieldset disabled=""/);
    const clone = render({ mode: "clone" });
    assert.match(clone, /id="clone-url"/);
    assert.doesNotMatch(clone, /id="init-branch"/);
    const app = renderToStaticMarkup(createElement(I18nProvider, { initialLanguage: language }, createElement(App)));
    assert.match(app, language === "vi" ? />Khởi tạo<\/button>/ : />Initialize<\/button>/);
    const error = localizeMessage(
      language,
      "Initialization failed. The destination folder may contain partial data.\nGit diagnostic",
    );
    assert.match(error, language === "vi" ? /^Khởi tạo thất bại/ : /^Initialization failed/);
    assert.ok(error.endsWith("Git diagnostic"));
  }
});

// Load the actual TSX components with the project's existing Vite transformer.
test("unavailable actions expose a disabled button and a focusable WIP trigger", async () => {
  const { WipButton } = await server.ssrLoadModule("/src/core/components/icon/WorkspaceControls.tsx");
  const html = renderToStaticMarkup(createElement(WipButton, { label: "Fetch", icon: "refresh-cw" }));
  assert.match(html, /tabindex="0" title="Not available yet" aria-label="Fetch"/);
  assert.match(html, /<button[^>]*disabled=""/);
  assert.match(html, /#refresh-cw/);
});

test("a form that can't be sent yet keeps its button reachable and says why", async () => {
  const { GroupDialog } = await server.ssrLoadModule("/src/pages/repositories/components/RepoGroupDialog.tsx");
  const submit = (group) =>
    renderToStaticMarkup(createElement(GroupDialog, { group, tabs: [], onSave() {}, onClose() {} })).match(
      /<button type="submit"[^>]*>/,
    )[0];
  const empty = submit(null);
  assert.match(empty, /aria-disabled="true"/);
  assert.match(empty, /title="Fill in the required fields first"/);
  assert.doesNotMatch(empty, / disabled=""/);
  assert.match(submit({ id: "g", name: "shop", paths: [] }), /title="Select at least one repository"/);
  assert.match(submit({ id: "g", name: "shop", paths: ["/example/a"] }), /aria-disabled="false"/);
});

test("the repository menu runs fetch", async () => {
  const { RepositoryMenu } = await server.ssrLoadModule("/src/app/components/RepositoryMenu.tsx");
  const menu = (mutating) =>
    renderToStaticMarkup(
      createElement(RepositoryMenu, {
        repositoryMenu: { current: null },
        mutating,
        bare: false,
        setBranchRequest() {},
        selectedCommit: null,
        onOpen() {},
        onFetch() {},
        mergeDisabled: false,
        openMerge() {},
        toggleTerminal() {},
        terminalOpen: false,
        toolView: "terminal",
        showToolView() {},
        openExternally() {},
        repositoryPath: "/example/project",
        repositoryName: "project",
        gitDir: "/example/project/.git",
      }),
    );
  const fetchButton = (html) =>
    html.match(/<button[^>]*>(?:(?!<\/button>).)*#refresh-cw(?:(?!<\/button>).)*<\/button>/)[0];
  assert.doesNotMatch(fetchButton(menu(false)), /disabled/);
  assert.match(fetchButton(menu(true)), /disabled=""/);
  assert.doesNotMatch(menu(false), /Not available yet/);
});

test("workspace keeps history visible and opens no diff before selecting a file", async () => {
  const { default: RepositoryWorkspace } = await server.ssrLoadModule("/src/app/RepositoryWorkspace.tsx");
  const html = renderToStaticMarkup(
    createElement(RepositoryWorkspace, {
      repositoryPath: "/example/project",
      repositoryName: "project",
      initialBranch: "main",
      gitDir: "/example/project/.git",
      bare: false,
      refreshRevision: 0,
      onRefresh() {},
      onOpen() {},
    }),
  );
  assert.match(html, /class="workspace-history"/);
  assert.doesNotMatch(html, /class="workspace-history" hidden/);
  assert.doesNotMatch(html, /class="diff-panel"/);
  assert.doesNotMatch(html, /Select a file to view differences/);
  assert.match(html, /Commit to main/);
  assert.match(html, /class="push-trigger" aria-label="Push"/);
  assert.match(html, /class="pull-trigger" aria-label="Pull"/);
  assert.match(html, /aria-label="Pull options" aria-haspopup="menu"/);
  assert.doesNotMatch(html, /title="WIP" aria-label="Pull"/);
  assert.doesNotMatch(html, /title="WIP" aria-label="Push"/);
  assert.match(html, /aria-label="Push destination"/);
  assert.doesNotMatch(html, /push-dialog/);
});

test("commit panel becomes a menu entry only when the layout preference asks for it", async () => {
  const { default: RepositoryWorkspace } = await server.ssrLoadModule("/src/app/RepositoryWorkspace.tsx");
  const props = {
    repositoryPath: "/example/project",
    repositoryName: "project",
    initialBranch: "main",
    gitDir: "/example/project/.git",
    bare: false,
    refreshRevision: 0,
    onRefresh() {},
    onOpen() {},
  };
  const plain = renderToStaticMarkup(createElement(RepositoryWorkspace, props));
  assert.doesNotMatch(plain, /commit-panel-toggle/);
  assert.doesNotMatch(plain, /commit-collapsed/);
  assert.match(plain, /class="workspace-worktree"/);
  const menu = renderToStaticMarkup(createElement(RepositoryWorkspace, { ...props, commitPanelInMenu: true }));
  assert.match(menu, /commit-panel-toggle[^>]*aria-expanded="true"/);
  assert.doesNotMatch(menu, /commit-collapsed/);
  // The commit panel takes the sidebar slot, so the repository view is closed while it is open.
  assert.match(menu, /class="repository-content sidebar-collapsed commit-in-menu commit-open"/);
  assert.match(menu, /sidebar-toggle[^>]*aria-expanded="false"/);
  assert.match(menu, /class="workspace-worktree"/);
});

test("pull menu exposes localized actions and distinct default controls", async () => {
  const { PullMenu, readPullMode, pullModes } = await server.ssrLoadModule(
    "/src/pages/branches/components/PullButton.tsx",
  );
  assert.deepEqual(
    pullModes.map((mode) => mode.id),
    ["fetch-all", "merge", "ff-only", "rebase"],
  );
  for (const mode of pullModes) assert.equal(readPullMode(mode.id), mode.id);
  for (const value of [null, "", "invalid", "fetch"]) assert.equal(readPullMode(value), "rebase");
  const actions = [],
    defaults = [];
  const props = {
    mode: "ff-only",
    disabled: false,
    onPull: (mode) => actions.push(mode),
    onDefault: (mode) => defaults.push(mode),
  };
  const html = renderToStaticMarkup(createElement(PullMenu, props));
  assert.match(html, /Pull \(fast-forward if possible\)/);
  assert.match(html, /Pull \(fast-forward only\)/);
  assert.match(html, /Pull \(rebase\)/);
  assert.match(html, /Set Pull \(fast-forward only\) as default \(current\)/);
  assert.match(html, /Fetch all/);
  assert.doesNotMatch(html, /disabled=""/);
  assert.equal((html.match(/class="pull-default"/g) ?? []).length, 4);
  assert.equal((html.match(/class="pull-default-dot checked"/g) ?? []).length, 1);
  const disabled = renderToStaticMarkup(createElement(PullMenu, { ...props, disabled: true }));
  assert.equal((disabled.match(/disabled=""/g) ?? []).length, 8);
  // Without a pullable branch only Fetch All stays usable.
  const detached = renderToStaticMarkup(createElement(PullMenu, { ...props, pullDisabled: true }));
  assert.equal((detached.match(/disabled=""/g) ?? []).length, 6);
  assert.match(detached, /role="menuitem" title="Update remote branches[^"]*"><span>Fetch all/);
});

test("direct push requires a configured destination on the selected remote", async () => {
  const { configuredDestination } = await server.ssrLoadModule("/src/pages/branches/components/PushButton.tsx");
  const info = {
    branch: "main",
    remotes: ["origin", "backup"],
    defaultRemote: "origin",
    upstreamRemote: "origin",
    upstreamBranch: "release",
  };
  assert.deepEqual(configuredDestination(info), { remote: "origin", branch: "release" });
  for (const changes of [
    { upstreamRemote: null },
    { upstreamBranch: null },
    { defaultRemote: "backup" },
    { remotes: [] },
  ]) {
    assert.equal(configuredDestination({ ...info, ...changes }), null);
  }
});

test("choosing a push destination or a pull upstream keeps the toolbar buttons in place", async () => {
  const { default: PushButton } = await server.ssrLoadModule("/src/pages/branches/components/PushButton.tsx");
  const { default: PullButton } = await server.ssrLoadModule("/src/pages/branches/components/PullButton.tsx");
  const props = {
    repositoryPath: "/example/project",
    refreshRevision: 0,
    operation: { current: false },
    busy: false,
    onBusyChange() {},
    onRefresh() {},
    onConflicts() {},
    onFetch: async () => {},
    setupOpen: true,
    onSetupChange() {},
  };
  const push = renderToStaticMarkup(createElement(PushButton, props));
  assert.match(push, /class="push-trigger"/);
  assert.match(push, /push-options"[^>]*aria-expanded="true"/);
  const pull = renderToStaticMarkup(createElement(PullButton, props));
  assert.match(pull, /class="pull-trigger"/);
  assert.match(pull, /pull-options"/);
});

test("the environments board has its own button beside the group switcher", async () => {
  const { I18nProvider } = await server.ssrLoadModule("/src/core/i18n/i18n.tsx");
  const { GroupSwitcher } = await server.ssrLoadModule("/src/pages/repositories/components/RepoGroupViews.tsx");
  const render = (props) =>
    renderToStaticMarkup(
      createElement(
        I18nProvider,
        { initialLanguage: "en" },
        createElement(GroupSwitcher, {
          state: { groups: [], activeId: null },
          tabs: [],
          busy: false,
          onSwitch() {},
          onSelectTab() {},
          onNew() {},
          onEdit() {},
          onEnvironments() {},
          ...props,
        }),
      ),
    ).match(/<button[^>]*class="environment-switch"[^>]*>/)?.[0];
  assert.match(render({}), /aria-label="Environments"/);
  assert.doesNotMatch(render({}), /disabled/);
  assert.match(render({ busy: true }), /disabled=""/);
  assert.match(render({ onEnvironments: null }), /disabled=""/);
  assert.match(render({ onEnvironments: null }), /title="Open a repository or a group to compare its environments\."/);
});

test("the sync tooltip uses the singular for a single commit", async () => {
  const { I18nProvider } = await server.ssrLoadModule("/src/core/i18n/i18n.tsx");
  const { WorkspaceStatusBar } = await server.ssrLoadModule("/src/app/components/WorkspaceStatusBar.tsx");
  const render = (sync) =>
    renderToStaticMarkup(
      createElement(
        I18nProvider,
        { initialLanguage: "en" },
        createElement(WorkspaceStatusBar, {
          branch: "dev",
          repositoryPath: "/example/project",
          appUpdate: { phase: "idle" },
          lastFetch: null,
          clock: 0,
          updatedAt: null,
          sync,
        }),
      ),
    );
  assert.match(render({ ahead: 1, behind: 13, published: 0 }), /title="1 commit to push · 13 commits to pull"/);
  assert.match(render({ ahead: 2, behind: 1, published: 0 }), /title="2 commits to push · 1 commit to pull"/);
});

test("the status bar never presents a failed fetch as a recent one", async () => {
  const { I18nProvider } = await server.ssrLoadModule("/src/core/i18n/i18n.tsx");
  const { WorkspaceStatusBar } = await server.ssrLoadModule("/src/app/components/WorkspaceStatusBar.tsx");
  const render = (lastFetch) =>
    renderToStaticMarkup(
      createElement(
        I18nProvider,
        { initialLanguage: "en" },
        createElement(WorkspaceStatusBar, {
          branch: "dev",
          repositoryPath: "/example/project",
          appUpdate: { phase: "idle" },
          lastFetch,
          clock: 600_000,
          updatedAt: null,
          sync: { ahead: 0, behind: 0, published: 0 },
        }),
      ),
    );
  assert.match(render(null), /Never fetched/);
  assert.match(render({ at: 300, failed: false }), /Fetched 5 minutes ago/);
  assert.match(render({ at: 300, failed: true }), /Last fetch failed 5 minutes ago/);
});

test("commit and stash files use the global view, with a fallback to the first repository layout", async () => {
  const { FileViewProvider } = await server.ssrLoadModule("/src/core/preferences/FileViewPreferences.tsx");
  const { CommitDetailsContent } = await server.ssrLoadModule("/src/pages/history/components/CommitDetailsPanel.tsx");
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const saved = new Map([["forktail.layout:/first", '{"tree":true}']]);
  const files = ["src/ui/a.ts", "src/ui/b.ts"].map((path) => ({ path, status: "modified" }));
  const details = {
    id: "a".repeat(40),
    parents: [],
    subject: "Test",
    message: "Test",
    author: "A",
    authorEmail: "a@example.test",
    timestamp: 1780000000,
    files,
  };
  const render = (repositoryPath, stash = false) =>
    renderToStaticMarkup(
      createElement(
        FileViewProvider,
        { repositoryPath },
        createElement(CommitDetailsContent, {
          details,
          selectedPath: files[0].path,
          onFile() {},
          onRemoveFromStash: stash ? () => {} : undefined,
        }),
      ),
    );
  try {
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: { getItem: (key) => saved.get(key) ?? null },
    });
    assert.match(render("/first"), /data-folder-path="src\/ui"/);
    saved.set("forktail.fileView", '{"tree":true,"descending":true}');
    const tree = render("/second", true);
    assert.match(tree, /file-view-toggle/);
    assert.match(tree, /data-folder-path="src\/ui".*?<details[^>]*open/);
    assert.match(
      tree,
      /data-file-path="src\/ui\/b.ts".*data-file-path="src\/ui\/a.ts" data-file-group="commit" aria-pressed="true"/,
    );
    assert.doesNotMatch(tree, /folder-stage-action|file-directory/);
    saved.set("forktail.fileView", '{"tree":false,"descending":false}');
    const list = render("/first");
    assert.doesNotMatch(list, /data-folder-path/);
    assert.match(list, /file-directory">src\/ui/);
    assert.ok(list.indexOf("a.ts") < list.indexOf("b.ts"));
  } finally {
    if (descriptor) Object.defineProperty(globalThis, "localStorage", descriptor);
    else delete globalThis.localStorage;
  }
});

test("commit details show historical metadata, escaped message and read-only file actions", async () => {
  const { CommitDetailsContent } = await server.ssrLoadModule("/src/pages/history/components/CommitDetailsPanel.tsx");
  const sha = "a".repeat(40),
    parent = "b".repeat(40);
  const details = {
    id: sha,
    parents: [parent, "c".repeat(40)],
    subject: "Historic title",
    message: "Historic title\n\nDescription <script>alert(1)</script>",
    author: "Historic author",
    authorEmail: "author@example.test",
    timestamp: 1780000000,
    committer: "Historic author",
    committerEmail: "author@example.test",
    committerTimestamp: 1780000000,
    files: [{ path: "new è.ts", originalPath: "old.ts", status: "renamed", indexStatus: " ", worktreeStatus: " " }],
  };
  const html = renderToStaticMarkup(
    createElement(CommitDetailsContent, { details, selectedPath: "new è.ts", onFile() {} }),
  );
  assert.match(html, /Historic author/);
  assert.match(html, /author@example.test/);
  assert.match(html, new RegExp(parent));
  assert.match(html, /first parent/);
  assert.match(html, /&lt;script&gt;/);
  assert.doesNotMatch(html, /<script>/);
  assert.equal((html.match(/Historic title/g) ?? []).length, 1);
  assert.match(html, /from old.ts/);
  assert.match(html, /old\.ts<span class="file-renamed-arrow">→<\/span><\/span><span class="file-name">new è\.ts/);
  assert.match(html, /data-file-group="commit" aria-pressed="true"/);
  assert.doesNotMatch(html, /file-stage-action|Stage all|Commit to/);
  const empty = renderToStaticMarkup(
    createElement(CommitDetailsContent, {
      details: { ...details, parents: [], files: [] },
      selectedPath: null,
      onFile() {},
    }),
  );
  assert.match(empty, /Initial commit/);
  assert.match(empty, /no file changes/);
});

test("English and Vietnamese catalogs cover UI keys with matching placeholders", async () => {
  const { catalogs, translate, resolveLanguage } = await server.ssrLoadModule("/src/core/i18n/i18n.tsx");
  const plural = /_(zero|one|two|few|many|other)$/;
  assert.deepEqual(
    Object.keys(catalogs.vi).sort(),
    Object.keys(catalogs.en)
      .filter((key) => !plural.test(key))
      .sort(),
  );
  for (const key of Object.keys(catalogs.en)) {
    assert.match(
      key,
      /^[a-z][A-Za-z0-9]*(\.[a-z][A-Za-z0-9_]*)+$/,
      `translation keys must be semantic English identifiers: ${key}`,
    );
    for (const language of plural.test(key) ? ["en"] : ["en", "vi"]) {
      assert.equal(typeof catalogs[language][key], "string", `${language}: ${key}`);
      assert(catalogs[language][key].length > 0, key);
      assert.deepEqual(
        [...catalogs[language][key].matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort(),
        [...catalogs.en[key].matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort(),
        key,
      );
    }
  }
  for (const file of readdirSync(new URL("..", import.meta.url), { recursive: true }).filter(
    (name) => name.endsWith(".tsx") && !name.endsWith("i18n.tsx"),
  )) {
    for (const match of readFileSync(new URL(`../${file}`, import.meta.url), "utf8").matchAll(
      /\bt\(("(?:[^"\\]|\\.)*")/g,
    )) {
      const key = JSON.parse(match[1]);
      assert(Object.hasOwn(catalogs.en, key), `${file}: missing translation: ${key}`);
    }
  }
  assert.equal(translate("en", "changes.stashSelected", { count: 3 }), "Stash 3 selected files");
  assert.equal(translate("vi", "changes.stashSelected", { count: 3 }), "Stash 3 file đã chọn");
  assert.equal(translate("en", "unknown message"), "unknown message");
  assert.equal(translate("en", "__proto__"), "__proto__");
  assert.equal(resolveLanguage(null, "en-GB"), "en");
  assert.equal(resolveLanguage("invalid", "vi-VN"), "vi");
  assert.equal(resolveLanguage(null, "de-DE"), "en");
  assert.equal(resolveLanguage(null), "en");
  assert.equal(resolveLanguage("it", "it-IT"), "en");
  assert.equal(resolveLanguage("it", "vi-VN"), "vi");
  assert.equal(resolveLanguage("vi", "en-US"), "vi");
  assert.equal(resolveLanguage(null, "vi-VN"), "vi");
  assert.equal(resolveLanguage("en", "vi-VN"), "en");
});

test("application messages switch language without changing paths or Git diagnostics", async () => {
  const { localizeMessage } = await server.ssrLoadModule("/src/core/i18n/i18n.tsx");
  const diagnostic = "fatal: Permission denied (publickey) <script>literal</script>";
  assert.equal(
    localizeMessage("en", `Could not prepare pull: The current branch changed. Reopen Pull and try again.`),
    "Could not prepare pull: The current branch changed. Reopen Pull and try again.",
  );
  assert.equal(
    localizeMessage("en", `Pull failed from origin/feature/è.\n${diagnostic}`),
    `Pull failed from origin/feature/è.\n${diagnostic}`,
  );
  assert.equal(
    localizeMessage("en", "The file is no longer in the selected list or has conflicts: src/File è.ts"),
    "The file is no longer in the selected list or has conflicts: src/File è.ts",
  );
  assert.equal(localizeMessage("vi", "Commit created · abc123"), "Đã tạo commit · abc123");
  assert.equal(localizeMessage("en", diagnostic), diagnostic);
});

test("real screens render in either language and preserve repository content", async () => {
  const { I18nProvider } = await server.ssrLoadModule("/src/core/i18n/i18n.tsx");
  const { default: App } = await server.ssrLoadModule("/src/app/App.tsx");
  const { CommitDetailsContent } = await server.ssrLoadModule("/src/pages/history/components/CommitDetailsPanel.tsx");
  const { PullMenu } = await server.ssrLoadModule("/src/pages/branches/components/PullButton.tsx");
  const render = (language, component, props = {}) =>
    renderToStaticMarkup(createElement(I18nProvider, { initialLanguage: language }, createElement(component, props)));
  const vietnamese = render("vi", App),
    english = render("en", App);
  assert.match(vietnamese, /Mở repository local/);
  assert.match(english, /Open a local repository/);
  assert.match(vietnamese, /aria-label="Ngôn ngữ"/);
  assert.match(english, /aria-label="Language"/);
  assert.match(english, /lang="en" aria-pressed="true"/);
  const details = {
    id: "a".repeat(40),
    parents: [],
    subject: "Open a local repository",
    message: "Open a local repository\n\nUser content <script>literal</script>",
    author: "Repository author",
    authorEmail: "author@example.test",
    timestamp: 1780000000,
    committer: "Repository author",
    committerEmail: "author@example.test",
    committerTimestamp: 1780000000,
    files: [{ path: "Select a file.ts", originalPath: null, status: "added", indexStatus: "A", worktreeStatus: " " }],
  };
  const enDetails = render("en", CommitDetailsContent, { details, selectedPath: null, onFile() {} });
  assert.match(enDetails, /Initial commit/);
  assert.match(enDetails, /Files changed/);
  assert.match(enDetails, /May/);
  assert.match(enDetails, /Open a local repository/);
  assert.match(enDetails, /Select a file.ts/);
  assert.match(enDetails, /&lt;script&gt;literal&lt;\/script&gt;/);
  assert.match(render("vi", CommitDetailsContent, { details, selectedPath: null, onFile() {} }), /tháng 5/);
  const enMenu = render("en", PullMenu, { mode: "ff-only", disabled: false, onPull() {}, onDefault() {} });
  assert.match(enMenu, /Pull \(fast-forward if possible\)/);
  assert.match(enMenu, /Set Pull \(fast-forward only\) as default \(current\)/);
});

test("saved language takes precedence and unavailable storage does not prevent rendering", async () => {
  const { I18nProvider, LanguageSelector, resolveLanguage } = await server.ssrLoadModule("/src/core/i18n/i18n.tsx");
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  try {
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        getItem(key) {
          assert.equal(key, "forktail.language");
          return "en";
        },
      },
    });
    const render = () => renderToStaticMarkup(createElement(I18nProvider, null, createElement(LanguageSelector)));
    assert.match(render(), /value="en"[^>]*selected=""/);
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      get() {
        throw new Error("storage denied");
      },
    });
    assert.match(render(), new RegExp(`value="${resolveLanguage(null, navigator.language)}"[^>]*selected=""`));
  } finally {
    if (descriptor) Object.defineProperty(globalThis, "localStorage", descriptor);
    else delete globalThis.localStorage;
  }
});

test("selected-file diff provides close, maximize and restore controls", async () => {
  const { default: DiffPanel } = await server.ssrLoadModule("/src/pages/changes/components/DiffPanel.tsx");
  const props = {
    repositoryPath: "/example",
    selection: { group: "unstaged", path: "src/App.tsx" },
    refreshRevision: 0,
    mode: "split",
    onModeChange() {},
    onClose() {},
    onToggleMaximize() {},
    operation: { current: false },
    externalBusy: false,
    onBusyChange() {},
    onRefresh() {},
  };
  for (const maximized of [false, true]) {
    const html = renderToStaticMarkup(createElement(DiffPanel, { ...props, maximized }));
    assert.match(html, /class="close-diff icon-button" aria-label="Close diff"/);
    assert.doesNotMatch(
      html,
      /autofocus/,
      "a closed discard dialog must not steal focus when a revision viewer mounts",
    );
    assert(
      html.includes(
        `<button class="diff-maximize icon-button" aria-label="${maximized ? "Restore diff" : "Maximize diff"}"`,
      ),
    );
    assert.match(
      html,
      new RegExp(
        `aria-pressed="${maximized}"[^>]*><svg[^>]*><use href="[^"]*#${maximized ? "minimize-2" : "maximize-2"}"`,
      ),
    );
  }
});

test("workspace exposes sidebar resize handles and removes the graph-diff divider", async () => {
  const { default: RepositoryWorkspace } = await server.ssrLoadModule("/src/app/RepositoryWorkspace.tsx");
  const { resizedValue } = await server.ssrLoadModule("/src/core/components/layout/ResizeHandle.tsx");
  const html = renderToStaticMarkup(
    createElement(RepositoryWorkspace, {
      repositoryPath: "/example",
      repositoryName: "example",
      initialBranch: "main",
      gitDir: "/example/.git",
      bare: false,
      refreshRevision: 0,
      onRefresh() {},
      onOpen() {},
    }),
  );
  assert.doesNotMatch(html, /class="diff-panel"/);
  assert.doesNotMatch(html, /Graph and diff height/);
  for (const label of ["Repository panel width", "Details panel width"]) {
    assert.match(html, new RegExp(`role="separator" aria-label="${label}"[^>]*tabindex="0"`));
  }
  assert.equal(resizedValue(52, 10, 20, 80), 62);
  assert.equal(resizedValue(52, -200, 20, 80), 20);
  assert.equal(resizedValue(52, 200, 20, 80), 80);
  assert.equal(resizedValue(28, -8, 20, 45), 20);
});

test("stash list exposes Apply, Pop and Delete with immutable identities and escaped labels", async () => {
  const { StashList } = await server.ssrLoadModule("/src/pages/branches/components/StashList.tsx");
  const { I18nProvider } = await server.ssrLoadModule("/src/core/i18n/i18n.tsx");
  const stashes = [
    { id: "a".repeat(40), selector: "stash@{0}", message: "On main: <script>literal</script>" },
    { id: "b".repeat(40), selector: "stash@{1}", message: "WIP on feature" },
  ];
  const render = (busy = false, language = "en", error = "") =>
    renderToStaticMarkup(
      createElement(
        I18nProvider,
        { initialLanguage: language },
        createElement(StashList, { stashes, busy, loading: false, error, onAction() {}, onRefresh() {} }),
      ),
    );
  const html = render();
  for (const label of ["Apply stash", "Pop stash", "Delete stash"]) assert(html.includes(label));
  assert.equal((html.match(/class="stash-entry"/g) ?? []).length, 2);
  assert.equal((html.match(/<button/g) ?? []).length, 6);
  assert.match(html, /stash@\{1\}/);
  assert.match(html, /&lt;script&gt;literal&lt;\/script&gt;/);
  assert.doesNotMatch(html, /<script>|wip-control/);
  assert.equal((render(true).match(/disabled=""/g) ?? []).length, 6);
  for (const label of ["Áp dụng stash", "Pop stash", "Xoá stash"]) assert(render(false, "vi").includes(label));
  assert.match(render(false, "en", "stash unavailable"), /role="alert"/);
});

test("stash list marks picked stashes and offers to delete them together", async () => {
  const { StashList } = await server.ssrLoadModule("/src/pages/branches/components/StashList.tsx");
  const { I18nProvider } = await server.ssrLoadModule("/src/core/i18n/i18n.tsx");
  const stashes = [
    { id: "a".repeat(40), selector: "stash@{0}", message: "First" },
    { id: "b".repeat(40), selector: "stash@{1}", message: "Second" },
    { id: "c".repeat(40), selector: "stash@{2}", message: "Third" },
  ];
  const render = (picked, language = "en") =>
    renderToStaticMarkup(
      createElement(
        I18nProvider,
        { initialLanguage: language },
        createElement(StashList, {
          stashes,
          busy: false,
          loading: false,
          error: "",
          onAction() {},
          onRefresh() {},
          picked,
          onPick() {},
          onDeletePicked() {},
          onClearPicked() {},
        }),
      ),
    );
  assert.doesNotMatch(render([]), /stash-picked-bar|stash-entry-picked/);
  const html = render([stashes[0].id, stashes[2].id]);
  assert.equal((html.match(/stash-entry-picked/g) ?? []).length, 2);
  assert.match(html, /Stashes selected: 2/);
  assert.match(html, /title="Delete 2 stashes"/);
  assert.match(html, /Shift-click to select multiple stashes/);
  assert.match(render([stashes[1].id], "vi"), /Số stash đã chọn: 1/);
});

test("graph visibility controls hide badges without altering branch merge links", async () => {
  const { CommitGraph } = await server.ssrLoadModule("/src/pages/history/components/CommitGraph.tsx");
  const { graphViewMenuItems } = await server.ssrLoadModule("/src/pages/history/components/GraphVisibility.tsx");
  const { GraphVisibilityButton } = await server.ssrLoadModule("/src/core/components/icon/WorkspaceControls.tsx");
  const history = {
    commits: [
      {
        id: "c".repeat(40),
        parents: ["b".repeat(40), "a".repeat(40)],
        subject: "Branch merge",
        author: "Author",
        timestamp: 1780000000,
      },
    ],
    refs: [
      { kind: "local", name: "main", target: "c".repeat(40), current: true },
      { kind: "tag", name: "release-label", target: "c".repeat(40), current: false },
      { kind: "stash", name: "stash@{0}", target: "c".repeat(40), current: false },
    ],
    wip: null,
    hasMore: false,
  };
  const render = (showTags, showStashes) =>
    renderToStaticMarkup(createElement(CommitGraph, { history, selected: null, onSelect() {}, showTags, showStashes }));
  assert.match(render(true, true), /release-label/);
  assert.match(render(true, true), /ref-stash/);
  assert.doesNotMatch(render(false, false), /release-label|ref-stash/);
  assert.match(render(false, false), /main/);
  assert.match(render(false, false), /merge-label/);
  assert.equal((render(false, false).match(/<path[^>]*stroke-width="2" fill="none"/g) ?? []).length, 2);
  let changed = null;
  const options = graphViewMenuItems(
    { tags: true, stashes: false },
    (value) => {
      changed = value;
    },
    (key) => key,
    () => {},
  );
  const toggles = options.filter((item) => "checked" in item);
  assert.deepEqual(
    toggles.map((item) => [item.id, item.checked]),
    [
      ["show-tags", true],
      ["show-stashes", false],
    ],
  );
  toggles[1].action();
  assert.deepEqual(changed, { tags: true, stashes: true });
  assert.ok(options.some((item) => item.id === "graph-settings"));
  const toggle = renderToStaticMarkup(
    createElement(GraphVisibilityButton, { visible: false, label: "Show all tags", onToggle() {} }),
  );
  assert.match(toggle, /aria-pressed="false"/);
  assert.match(toggle, /#eye-off/);
  assert.doesNotMatch(toggle, /disabled|wip-control/);
});

test("stash graph labels show names without selectors or branch prefixes and escape markup", async () => {
  const { CommitGraph } = await server.ssrLoadModule("/src/pages/history/components/CommitGraph.tsx");
  const base = "a".repeat(40),
    stash = "b".repeat(40);
  const history = {
    commits: [
      { id: stash, parents: [base], subject: "On main: saved <work>", author: "Test", timestamp: 1780000000 },
      { id: base, parents: [], subject: "", author: "Test", timestamp: 1780000000 },
    ],
    refs: [
      { kind: "stash", name: "stash@{0}", target: stash, current: false },
      { kind: "stash", name: "stash@{1}", target: base, current: false },
    ],
    wip: null,
    hasMore: false,
  };
  for (const [subject, label] of [
    ["On main: saved <work>", "saved &lt;work&gt;"],
    ["On (no branch): Feedback: da valutare", "Feedback: da valutare"],
    ["Security Plan", "Security Plan"],
    ["WIP on main: abc123 commit", "WIP on main: abc123 commit"],
  ]) {
    history.commits[0].subject = subject;
    const html = renderToStaticMarkup(createElement(CommitGraph, { history, selected: null, onSelect() {} }));
    const badge = html.match(/<span[^>]*class="ref-badge ref-stash [^]*?<\/td>/)[0];
    assert.ok(badge.includes(`title="Stash: ${label}"`));
    assert.equal(badge.replace(/<[^>]*>/g, ""), `Stash: ${label}`);
    assert.doesNotMatch(badge, /stash@|<work>/);
    assert.match(html, /title="Stash: stash@\{1\}"/);
    assert.equal(history.refs[0].name, "stash@{0}");
  }
});

test("stash graph nodes use a dotted square and tray with a dotted parent link", async () => {
  const { CommitGraph } = await server.ssrLoadModule("/src/pages/history/components/CommitGraph.tsx");
  const base = "a".repeat(40),
    stash = "b".repeat(40);
  const commit = (id, parents, subject) => ({ id, parents, subject, author: "Test", timestamp: 1780000000 });
  const history = {
    commits: [commit(stash, [base], "Saved changes"), commit(base, [], "Base commit")],
    refs: [{ kind: "stash", name: "stash@{0}", target: stash, current: false }],
    wip: { parent: base, staged: 0, unstaged: 1, untracked: 0, conflicts: 0, files: 1 },
    hasMore: false,
  };
  const html = renderToStaticMarkup(
    createElement(CommitGraph, { history, selected: stash, onSelect() {}, onWorktree() {} }),
  );
  assert.equal((html.match(/class="graph-stash-node"/g) ?? []).length, 1);
  assert.match(
    html,
    /<g[^>]*class="graph-stash-node"[^>]*><title>Stash<\/title><rect[^>]*width="22"[^>]*stroke-dasharray="1 3"/,
  );
  assert.match(html, /<path[^>]*stroke-dasharray="1 3" stroke-linecap="round"/);
  // Ordinary commit stays circular; the working directory retains its dotted circle.
  assert.equal((html.match(/<circle opacity=/g) ?? []).length, 2);
  assert.match(html, /<circle[^>]*r="6"[^>]*stroke-dasharray="3 2"/);
  assert.match(html, /<circle[^>]*r="3.5"/);
});

test("graph column preferences clamp widths, retain Commit and control actual table cells", async () => {
  const { readGraphColumns, columnWidth } = await server.ssrLoadModule("/src/pages/history/utils/graph-columns.ts");
  const { CommitGraph } = await server.ssrLoadModule("/src/pages/history/components/CommitGraph.tsx");
  const defaults = readGraphColumns(null);
  assert.deepEqual(readGraphColumns("{broken"), defaults);
  assert.deepEqual(readGraphColumns("null"), defaults);
  const columns = readGraphColumns(
    '{"graph":{"visible":false,"width":-10},"commit":{"visible":false,"width":999999},"author":{"visible":false},"date":{"visible":false},"sha":{"width":"bad"}}',
  );
  assert.equal(columns.graph.width, 48);
  assert.equal(columns.commit.width, 1600);
  assert.equal(columns.commit.visible, true);
  assert.equal(columns.sha.width, defaults.sha.width);
  assert.equal(columnWidth("author", 85), 85);
  assert.equal(columnWidth("date", -100), 70);
  const history = {
    commits: [
      { id: "a".repeat(40), parents: [], subject: "Visible message", author: "Hidden author", timestamp: 1780000000 },
    ],
    refs: [],
    wip: null,
    hasMore: false,
  };
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  try {
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        getItem(key) {
          assert.equal(key, "forktail.graphColumns:/example");
          return JSON.stringify(columns);
        },
      },
    });
    const html = renderToStaticMarkup(
      createElement(CommitGraph, { history, selected: null, onSelect() {}, repositoryPath: "/example" }),
    );
    assert.match(html, /Visible message/);
    assert.doesNotMatch(html, /graph-cell|commit-author-column|commit-date-column|Hidden author/);
    assert.equal((html.match(/<col style=/g) ?? []).length, 3);
    assert.equal((html.match(/role="separator"/g) ?? []).length, 3);
    assert.match(html, /aria-label="Resize Commit column"/);
    assert.match(html, /data-column="sha"/);
  } finally {
    if (descriptor) Object.defineProperty(globalThis, "localStorage", descriptor);
    else delete globalThis.localStorage;
  }
});

test("graph columns fit the panel: Commit takes spare room, then SHA hides and Author keeps its avatar", async () => {
  const { readGraphColumns, fitGraphColumns, compactAuthorWidth } = await server.ssrLoadModule(
    "/src/pages/history/utils/graph-columns.ts",
  );
  const columns = readGraphColumns(null);
  const ids = ["graph", "refs", "commit", "author", "sha", "date"];
  const sum = (fit) => Object.values(fit.widths).reduce((total, width) => total + width, 0);
  // Not measured yet: the saved widths stay.
  assert.deepEqual(
    fitGraphColumns(ids, columns, 0, 112, 46).widths,
    Object.fromEntries(ids.map((id) => [id, columns[id].width])),
  );
  const wide = fitGraphColumns(ids, columns, 1200, 112, 46);
  assert.equal(wide.widths.commit, columns.commit.width + 140);
  assert.equal(wide.widths.date, 56);
  assert.equal(wide.lent, columns.date.width - 56);
  assert.deepEqual(wide.squeezed, []);
  // The 576px panel of a 1280px window: every column but SHA stays on screen without scrolling.
  const narrow = fitGraphColumns(ids, columns, 576, 112, 46);
  assert.deepEqual(narrow.squeezed, ["sha"]);
  assert.equal(narrow.widths.sha, undefined);
  assert.equal(narrow.widths.author, compactAuthorWidth);
  assert.equal(narrow.compactAuthor, true);
  assert.equal(narrow.compactDate, false);
  assert.equal(narrow.widths.date, 56);
  assert.equal(narrow.widths.refs, 120);
  assert.ok(narrow.widths.commit >= 140);
  assert.equal(sum(narrow) + 112, 576);
  // Lanes in use are never cut.
  assert.ok(fitGraphColumns(ids, columns, 576, 112, 90).widths.graph >= 90);
  // Columns the person hid are not counted.
  const noSha = fitGraphColumns(["graph", "refs", "commit", "date"], columns, 576, 112, 46);
  assert.equal(noSha.compactAuthor, false);
  assert.deepEqual(noSha.squeezed, []);
  const shaLast = fitGraphColumns(["graph", "refs", "commit", "date", "sha"], columns, 480, 64, 46);
  assert.deepEqual(shaLast.squeezed, ["sha"]);
  assert.equal(shaLast.widths.date, 56);
  assert.equal(shaLast.lent, columns.date.width - 56);
  assert.equal(sum(shaLast) + 64, 480);
  const commitLast = fitGraphColumns(["graph", "refs", "author", "date", "commit"], columns, 1200, 64, 46);
  assert.equal(commitLast.lent, 0);
  assert.equal(commitLast.widths.date, columns.date.width);
});

test("theme choices expose every palette and apply all colors including light mode and graph lanes", async () => {
  const { themes, themeLanes, resolveTheme, savedTheme, applyTheme, readableTone, textSurfaces } =
    await server.ssrLoadModule("/src/core/theme/themes.ts");
  const { ThemeChoices, themePaletteCommand } = await server.ssrLoadModule("/src/app/ThemeChoices.tsx");
  assert.equal(themes.length, 12);
  assert.equal(new Set(themes.map((theme) => theme.id)).size, 12);
  for (const flavor of ["latte", "frappe", "macchiato", "mocha"])
    assert(themes.some((theme) => theme.id === `catppuccin-${flavor}`));
  for (const value of [null, "", "missing", "__proto__"]) assert.equal(resolveTheme(value), "forktail");
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "document");
  const storage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const values = new Map(),
    root = {
      dataset: {},
      style: {
        setProperty(key, value) {
          values.set(key, value);
        },
      },
    };
  try {
    Object.defineProperty(globalThis, "document", { configurable: true, value: { documentElement: root } });
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        getItem() {
          return "nord";
        },
      },
    });
    assert.equal(savedTheme(), "nord");
    for (const theme of themes) {
      applyTheme(theme.id);
      assert.equal(root.dataset.theme, theme.id);
      assert.equal(root.style.colorScheme, theme.mode);
      for (const key of [
        "bg",
        "panel",
        "raised",
        "border",
        "text",
        "muted",
        "accent",
        "purple",
        "blue",
        "red",
        "green",
        "yellow",
        "cyan",
        "orange",
      ]) {
        assert.match(theme[key], /^#[a-f0-9]{6}$/i);
        if (key !== "muted") assert.equal(values.get(`--${key}`), theme[key]);
      }
      assert.equal(
        values.get("--muted"),
        readableTone(theme.muted, textSurfaces(theme, theme.muted), theme.mode),
        `${theme.id}: secondary text is not kept readable`,
      );
      assert.equal(values.get("--on-accent"), theme.mode === "light" ? "#ffffff" : theme.bg);
      const lanes = themeLanes(theme);
      assert.equal(lanes.length, 7);
      assert.equal(new Set(lanes).size, 7, `${theme.id}: graph lanes repeat a color`);
      lanes.forEach((color, index) => assert.equal(values.get(`--lane-${index}`), color));
      const html = renderToStaticMarkup(createElement(ThemeChoices, { selected: theme.id, onChange() {} }));
      // Closed, the select shows only the saved theme; the list opens on demand.
      assert.match(html, /aria-haspopup="listbox"/);
      assert.match(html, /aria-expanded="false"/);
      assert(html.includes(theme.name));
      assert(!html.includes('role="option"'));
    }
    // The palette list previews the highlighted theme, restores the saved one on cancel and saves only on run.
    let chosen = null;
    const command = themePaletteCommand(
      "nord",
      (id) => {
        chosen = id;
      },
      (key) => key,
    );
    const items = command.items();
    assert.equal(items.length, themes.length + 1);
    assert.deepEqual(
      items.filter((item) => item.checked).map((item) => item.id),
      ["theme:nord"],
    );
    items.find((item) => item.id === "theme:dracula").preview();
    assert.equal(root.dataset.theme, "dracula");
    assert.equal(chosen, null);
    command.cancel();
    assert.equal(root.dataset.theme, "nord");
    items.find((item) => item.id === "theme:gruvbox-light").run();
    assert.equal(chosen, "gruvbox-light");
    assert.equal(resolveTheme("system"), "system");
    applyTheme("system");
    assert.equal(root.dataset.theme, "forktail");
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        getItem() {
          throw new Error("blocked");
        },
      },
    });
    assert.equal(savedTheme(), "forktail");
  } finally {
    for (const [key, value] of [
      ["document", descriptor],
      ["localStorage", storage],
    ]) {
      if (value) Object.defineProperty(globalThis, key, value);
      else delete globalThis[key];
    }
  }
});

test("theme text and primary actions keep readable contrast in every palette", async () => {
  const { themes } = await server.ssrLoadModule("/src/core/theme/themes.ts");
  const luminance = (hex) => {
    const channels = [1, 3, 5]
      .map((start) => parseInt(hex.slice(start, start + 2), 16) / 255)
      .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
    return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
  };
  const contrast = (a, b) =>
    (Math.max(luminance(a), luminance(b)) + 0.05) / (Math.min(luminance(a), luminance(b)) + 0.05);
  for (const theme of themes) {
    for (const background of [theme.bg, theme.panel]) {
      assert(contrast(theme.text, background) >= 4.5, `${theme.id}: text contrast`);
      assert(contrast(theme.muted, background) >= 4.5, `${theme.id}: secondary text contrast`);
    }
    assert(
      contrast(theme.mode === "light" ? "#ffffff" : theme.bg, theme.accent) >= 4.5,
      `${theme.id}: primary action contrast`,
    );
  }
});

test("changes toolbar icons explain themselves on hover, disabled ones included", async () => {
  const { default: WorktreePanel } = await server.ssrLoadModule("/src/pages/changes/components/WorktreePanel.tsx");
  const html = renderToStaticMarkup(
    createElement(WorktreePanel, {
      repositoryPath: "/example",
      refreshRevision: 0,
      onRefresh() {},
      selection: null,
      setSelection() {},
      branch: "main",
      onChanges() {},
      operation: { current: false },
      externalBusy: false,
      onBusyChange() {},
      onStash() {},
      head: "a".repeat(40),
    }),
  );
  // Every toolbar action is wrapped, so a disabled button still gets a tooltip: WebKit reports no
  // pointer events for disabled buttons, and the wrapper receives them instead.
  for (const selector of ["new-file-trigger", "discard-all-trigger", "sort-files"]) {
    assert.match(html, new RegExp(`<span class="tooltip-anchor "><button class="icon-button ${selector}"`), selector);
  }
  assert.match(html, /<span class="tooltip-anchor "><button aria-pressed="true" aria-label="List"/);
  assert.match(html, /<span class="tooltip-anchor "><button aria-pressed="false" aria-label="Tree"/);
  // The native title would show a second, slower tooltip next to the custom one.
  assert.doesNotMatch(html, /class="icon-button (?:new-file-trigger|discard-all-trigger|sort-files)"[^>]*title=/);
});

test("tree view stages a whole folder with one action", async () => {
  const { FolderRows } = await server.ssrLoadModule("/src/core/components/files/FileRows.tsx");
  const { buildFileTree } = await server.ssrLoadModule("/src/core/git/worktree.ts");
  const files = [
    { path: "src/App.tsx", originalPath: null, status: "modified", indexStatus: " ", worktreeStatus: "M" },
    { path: "src/components/File.tsx", originalPath: null, status: "modified", indexStatus: " ", worktreeStatus: "M" },
    { path: "README.md", originalPath: null, status: "modified", indexStatus: " ", worktreeStatus: "M" },
  ];
  const actions = [];
  const render = (group) =>
    renderToStaticMarkup(
      createElement(
        "ul",
        null,
        createElement(FolderRows, {
          node: buildFileTree(files),
          descending: false,
          path: "folders:unstaged",
          group,
          disabled: false,
          onAction: (paths, target) => actions.push([paths, target]),
          renderFile: (file) => createElement("li", { key: file.path, className: "file-row" }, file.path),
        }),
      ),
    );
  const unstaged = render("unstaged");
  // The folder action counts every file below it, subfolders included.
  assert.match(unstaged, /class="folder-stage-action stage-action"/);
  assert.match(unstaged, /aria-label="Stage folder \(2 files\): src"/);
  assert.match(unstaged, /title="Stage folder \(2 files\)"/);
  const staged = render("staged");
  assert.match(staged, /class="folder-stage-action unstage-action"/);
  assert.match(staged, /aria-label="Unstage folder \(2 files\): src"/);
  // Conflicted files are resolved one by one, so no folder action is offered.
  assert.doesNotMatch(render("conflicts"), /folder-stage-action/);
  assert.deepEqual(actions, []);
});

test("commit composer has a keyboard accessible resize handle without remounting the form", async () => {
  const { default: WorktreePanel } = await server.ssrLoadModule("/src/pages/changes/components/WorktreePanel.tsx");
  const html = renderToStaticMarkup(
    createElement(WorktreePanel, {
      repositoryPath: "/example",
      refreshRevision: 0,
      onRefresh() {},
      selection: null,
      setSelection() {},
      branch: "feat/example",
      onChanges() {},
      operation: { current: false },
      externalBusy: false,
      onBusyChange() {},
      onStash() {},
    }),
  );
  assert.match(html, /--composer-size:42%/);
  assert.match(
    html,
    /class="workspace-resizer commit-composer-resizer" role="separator" aria-label="Commit and stash panel height" aria-orientation="horizontal" aria-valuemin="20" aria-valuemax="70" aria-valuenow="42" aria-valuetext="42%" tabindex="0"/,
  );
  assert.equal((html.match(/class="commit-form"/g) ?? []).length, 1);
  assert.match(html, /Commit to feat\/example/);
});

test("diff navigation exposes hunk count, boundary controls and the Hunk view", async () => {
  const { DiffNavigation } = await server.ssrLoadModule("/src/pages/changes/components/DiffControls.tsx");
  const { default: DiffPanel } = await server.ssrLoadModule("/src/pages/changes/components/DiffPanel.tsx");
  for (const [current, count, disabled] of [
    [0, 0, 2],
    [0, 3, 1],
    [1, 3, 0],
    [2, 3, 1],
  ]) {
    const html = renderToStaticMarkup(createElement(DiffNavigation, { current, count, onNavigate() {} }));
    assert.equal((html.match(/disabled=""/g) ?? []).length, disabled);
    assert.match(html, /aria-label="Previous difference"/);
    assert.match(html, /aria-label="Next difference"/);
    assert.match(html, new RegExp(`aria-label="Hunk ${count ? current + 1 : 0} of ${count}"`));
  }
  const html = renderToStaticMarkup(
    createElement(DiffPanel, {
      repositoryPath: "/example",
      selection: null,
      refreshRevision: 0,
      mode: "hunk",
      onModeChange() {},
      onClose() {},
      maximized: false,
      onToggleMaximize() {},
    }),
  );
  assert.match(html, /aria-pressed="true" title="Hunk view">Hunk/);
  // Whitespace stays visible unless the user opts in.
  assert.match(html, /<button class="diff-whitespace" aria-pressed="false" disabled="" aria-label="Ignore whitespace"/);
  assert.match(html, /aria-label="Hunk diff"/);
});

test("file views render safe previews, syntax-colored code and configurable line numbers", async () => {
  const { default: FilePreview } = await server.ssrLoadModule("/src/pages/changes/components/FilePreview.tsx");
  const file = { content: "const value = 1;\n", dataUrl: null, binary: false, tooLarge: false, image: false };
  const numbered = renderToStaticMarkup(
    createElement(FilePreview, { path: "main.ts", file, syntaxHighlighting: true, lineNumbers: true, codeOnly: true }),
  );
  assert(numbered.includes('class="file-line-number">1</td>'));
  assert.match(numbered, /hljs-keyword/);
  const plain = renderToStaticMarkup(
    createElement(FilePreview, {
      path: "main.ts",
      file,
      syntaxHighlighting: false,
      lineNumbers: false,
      codeOnly: true,
    }),
  );
  assert.doesNotMatch(plain, /file-line-number|hljs-keyword/);
  const html = renderToStaticMarkup(
    createElement(FilePreview, {
      path: "index.html",
      file: { ...file, content: "<script>alert(1)</script><h1>Preview</h1>" },
      syntaxHighlighting: true,
      lineNumbers: true,
    }),
  );
  assert.match(html, /sandbox=""/);
  assert.match(html, /Content-Security-Policy/);
  assert.doesNotMatch(html, /allow-scripts/);
  const markdown = renderToStaticMarkup(
    createElement(FilePreview, {
      path: "README.md",
      file: { ...file, content: "# Title\n\n<script>text</script>" },
      syntaxHighlighting: true,
      lineNumbers: true,
    }),
  );
  assert.match(markdown, /<h1>Title<\/h1>/);
  assert.match(markdown, /&lt;script&gt;/);
  assert.doesNotMatch(markdown, /<script>/);
});

test("hunk actions offer Stage and Discard for unstaged changes and Unstage for staged changes", async () => {
  const { HunkActions } = await server.ssrLoadModule("/src/pages/changes/components/DiffControls.tsx");
  const unstaged = renderToStaticMarkup(createElement(HunkActions, { staged: false, disabled: false, onAction() {} }));
  assert.match(unstaged, /Discard hunk/);
  assert.match(unstaged, /Stage hunk/);
  assert.doesNotMatch(unstaged, /Unstage hunk|disabled|wip-control/);
  const staged = renderToStaticMarkup(createElement(HunkActions, { staged: true, disabled: false, onAction() {} }));
  assert.match(staged, /Unstage hunk/);
  assert.doesNotMatch(staged, /Discard hunk/);
  const blocked = renderToStaticMarkup(createElement(HunkActions, { staged: false, disabled: true, onAction() {} }));
  assert.equal((blocked.match(/disabled=""/g) ?? []).length, 2);
  const whitespace = renderToStaticMarkup(
    createElement(HunkActions, {
      staged: false,
      disabled: true,
      disabledReason: "Turn off “Ignore whitespace” to act on individual hunks",
      onAction() {},
    }),
  );
  assert.equal((whitespace.match(/title="Turn off “Ignore whitespace”/g) ?? []).length, 2);
  const oneLine = renderToStaticMarkup(
    createElement(HunkActions, {
      staged: false,
      disabled: false,
      selectedCount: 1,
      onClearSelection() {},
      onAction() {},
    }),
  );
  assert.match(oneLine, /Clear/);
  assert.match(oneLine, /Discard 1 line/);
  assert.match(oneLine, /Stage 1 line/);
  const manyStaged = renderToStaticMarkup(
    createElement(HunkActions, {
      staged: true,
      disabled: false,
      selectedCount: 3,
      onClearSelection() {},
      onAction() {},
    }),
  );
  assert.match(manyStaged, /Unstage 3 lines/);
  assert.doesNotMatch(manyStaged, /Discard/);
});

test("repository sidebar restores visibility and keeps a labelled reopen control", async () => {
  const { default: RepositoryWorkspace } = await server.ssrLoadModule("/src/app/RepositoryWorkspace.tsx");
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const props = {
    repositoryPath: "/example",
    repositoryName: "example",
    initialBranch: "main",
    gitDir: "/example/.git",
    bare: false,
    refreshRevision: 0,
    onRefresh() {},
    onOpen() {},
  };
  try {
    for (const [saved, open] of [
      ["hidden", false],
      ["visible", true],
      [null, true],
    ]) {
      Object.defineProperty(globalThis, "localStorage", {
        configurable: true,
        value: {
          getItem(key) {
            return key === "forktail.repositorySidebar" ? saved : null;
          },
        },
      });
      const html = renderToStaticMarkup(createElement(RepositoryWorkspace, props));
      assert.match(html, new RegExp(`class="repository-content ${open ? "sidebar-open" : "sidebar-collapsed"}"`));
      const sidebarId = html.match(/<aside id="([^"]+)" class="repository-sidebar"/)[1];
      // The toggle carries data-open too, so match the attributes without relying on their order.
      const toggle = html.match(/<button[^>]*class="icon-button sidebar-toggle"[^>]*>/)[0];
      assert(toggle.includes(`aria-label="${open ? "Hide" : "Show"} repository panel"`));
      assert(toggle.includes(`aria-expanded="${open}"`));
      assert(toggle.includes(`aria-controls="${sidebarId}"`));
      assert(html.includes(`id="${sidebarId}" class="repository-sidebar"${open ? "" : ' inert=""'}`));
      assert.doesNotMatch(html, /class="diff-panel"/);
      assert.match(html, /class="workspace-history"/);
    }
  } finally {
    if (descriptor) Object.defineProperty(globalThis, "localStorage", descriptor);
    else delete globalThis.localStorage;
  }
});

test("merged graph retains search, column controls, stash markers and copy SHA together", async () => {
  const { default: HistoryGraph } = await server.ssrLoadModule("/src/pages/history/components/HistoryGraph.tsx");
  const { CommitGraph } = await server.ssrLoadModule("/src/pages/history/components/CommitGraph.tsx");
  const toolbar = renderToStaticMarkup(
    createElement(HistoryGraph, {
      repositoryPath: "/example",
      refreshRevision: 0,
      onRefresh() {},
      onHistory() {},
      selected: null,
      onSelect() {},
      onWorktree() {},
      visibility: { tags: true, stashes: true },
      onVisibilityChange() {},
    }),
  );
  // Search lives in the palette; the graph keeps refresh and options next to its column headings.
  assert.doesNotMatch(toolbar, /aria-label="Search commits"/);
  assert.match(toolbar, /class="graph-tools"/);
  assert.doesNotMatch(toolbar, /class="graph-options"/);
  const id = "a".repeat(40);
  const graph = renderToStaticMarkup(
    createElement(CommitGraph, {
      history: {
        commits: [{ id, parents: [], subject: "Saved work", author: "Author", timestamp: 1780000000 }],
        refs: [{ kind: "stash", name: "stash@{0}", target: id, current: false }],
        wip: null,
        hasMore: false,
      },
      selected: id,
      onSelect() {},
    }),
  );
  assert.match(graph, /class="graph-stash-node"/);
  assert.match(graph, /aria-label="Copy SHA"/);
  assert.match(graph, /class="graph-column-resizer"/);
});

test("merged workspace retains active amend and branch creation with stash and theme controls", async () => {
  const { default: WorktreePanel } = await server.ssrLoadModule("/src/pages/changes/components/WorktreePanel.tsx");
  const { default: RepositoryWorkspace } = await server.ssrLoadModule("/src/app/RepositoryWorkspace.tsx");
  const common = {
    repositoryPath: "/example",
    branch: "main",
    refreshRevision: 0,
    onRefresh() {},
    selection: null,
    setSelection() {},
    onChanges() {},
    operation: { current: false },
    externalBusy: false,
    onBusyChange() {},
    onStash() {},
  };
  const panel = renderToStaticMarkup(createElement(WorktreePanel, { ...common, head: "a".repeat(40) }));
  assert.match(panel, /class="commit-options-button"[^>]*aria-haspopup="menu"/);
  assert.match(panel, /commit-composer-resizer/);
  const html = renderToStaticMarkup(
    createElement(RepositoryWorkspace, {
      repositoryPath: "/example",
      repositoryName: "example",
      initialBranch: "main",
      gitDir: "/example/.git",
      bare: false,
      refreshRevision: 0,
      onRefresh() {},
      onOpen() {},
      onSettings() {},
    }),
  );
  assert.match(html, /class="action-trigger"/);
  assert.match(html, /class="stash-toolbar"/);
  assert.match(html, /class="icon-button sidebar-toggle"/);
  assert.match(html, /class="icon-button" aria-label="Settings"/);
});

test("cherry-pick preview lists the exact commit order and target branch", async () => {
  const { CommitOperationDialog, CommitOperationProgress } = await server.ssrLoadModule(
    "/src/pages/history/components/CommitOperationDialogs.tsx",
  );
  const request = {
    kind: "cherry-pick",
    commits: [
      { id: "a".repeat(40), subject: "First selected" },
      { id: "b".repeat(40), subject: "Second selected" },
    ],
    branch: "feature/target",
    head: "c".repeat(40),
  };
  const html = renderToStaticMarkup(
    createElement(CommitOperationDialog, { request, busy: false, error: "", onClose() {}, onSubmit() {} }),
  );
  assert.match(html, /Cherry-pick onto feature\/target/);
  assert.ok(html.indexOf("First selected") < html.indexOf("Second selected"));
  assert.match(html, /aaaaaaa/);
  assert.match(html, /bbbbbbb/);
  assert.match(html, /class="primary">Cherry-pick/);
  const progress = renderToStaticMarkup(
    createElement(CommitOperationProgress, {
      state: { active: true, conflicts: 1, detail: "" },
      busy: false,
      onAction() {},
      onWorktree() {},
    }),
  );
  assert.match(progress, /disabled="">Continue/);
  assert.match(progress, /Skip commit/);
  assert.match(progress, /Abort cherry-pick/);
  assert.match(progress, /select it to resolve it here/);
});

test("revert preview identifies the commit and requires explicit mainline choice for merges", async () => {
  const { CommitOperationDialog, CommitOperationProgress } = await server.ssrLoadModule(
    "/src/pages/history/components/CommitOperationDialogs.tsx",
  );
  const { I18nProvider, localizeMessage } = await server.ssrLoadModule("/src/core/i18n/i18n.tsx");
  const request = {
    kind: "revert",
    commits: [{ id: "a".repeat(40), parents: ["b".repeat(40)], subject: "Undo <script> è" }],
    branch: "feature/target",
    head: "c".repeat(40),
  };
  const props = { request, busy: false, error: "", onClose() {}, onSubmit() {} };
  const render = (props, language = "en") =>
    renderToStaticMarkup(
      createElement(I18nProvider, { initialLanguage: language }, createElement(CommitOperationDialog, props)),
    );
  const html = render(props);
  assert.match(html, /Revert on feature\/target/);
  assert.match(html, /Undo &lt;script&gt; è/);
  assert.match(html, /Existing history stays unchanged/);
  assert.match(html, /class="primary">Revert commit/);
  assert.doesNotMatch(html, /<select/);
  const merge = render({
    ...props,
    request: { ...request, commits: [{ ...request.commits[0], parents: ["b".repeat(40), "c".repeat(40)] }] },
  });
  assert.doesNotMatch(merge, /<select/);
  assert.match(merge, /role="radiogroup" aria-label="Mainline parent of the merge"/);
  assert.equal((merge.match(/type="radio"/g) ?? []).length, 2);
  assert.doesNotMatch(merge, /checked=""/);
  assert.match(merge, /Parent 1 · <code>bbbbbbb/);
  assert.match(merge, /Parent 2 · <code>ccccccc/);
  assert.match(merge, /class="primary" disabled="">Revert commit/);
  assert.match(render(props, "en"), /A new commit will undo/);
  const progress = renderToStaticMarkup(
    createElement(CommitOperationProgress, {
      state: { kind: "revert", active: true, conflicts: 1, detail: "" },
      busy: false,
      onAction() {},
      onWorktree() {},
    }),
  );
  assert.match(progress, /aria-label="Revert in progress"/);
  assert.match(progress, /disabled="">Continue/);
  assert.match(progress, /Skip commit/);
  assert.match(progress, /Abort revert/);
  assert.doesNotMatch(progress, /Abort cherry-pick/);
  assert.equal(
    localizeMessage("en", "The branch or HEAD changed. Reopen Revert and try again."),
    "The branch or HEAD changed. Reopen Revert and try again.",
  );
  assert.equal(
    localizeMessage("en", "Revert did not complete: fatal: hook è"),
    "Revert did not complete: fatal: hook è",
  );
});

test("revert alone exposes commit menus without adding them to WIP or stashes", async () => {
  const { CommitGraph } = await server.ssrLoadModule("/src/pages/history/components/CommitGraph.tsx");
  const id = "a".repeat(40),
    stash = "b".repeat(40);
  const history = {
    commits: [
      { id, parents: [], subject: "Commit", author: "Test", timestamp: 1780000000 },
      { id: stash, parents: [id], subject: "Stash", author: "Test", timestamp: 1780000000 },
    ],
    refs: [{ kind: "stash", name: "stash@{0}", target: stash, current: false }],
    wip: { parent: id, staged: 1, unstaged: 0, untracked: 0, conflicts: 0, files: 1 },
    hasMore: false,
  };
  const html = renderToStaticMarkup(
    createElement(CommitGraph, { history, selected: null, onSelect() {}, onRevert() {} }),
  );
  const commitButtons = html.match(/<button class="commit-subject commit-select[^>]*>/g) ?? [];
  assert.equal(commitButtons.filter((button) => button.includes('aria-haspopup="menu"')).length, 1);
  assert.doesNotMatch(html, /wip-select[^>]*aria-haspopup/);
});

test("conflict resolver exposes current and incoming line choices and a whole-file entry point", async () => {
  const { ConflictChoices } = await server.ssrLoadModule("/src/pages/changes/components/ConflictChoices.tsx");
  const { conflictParts } = await server.ssrLoadModule("/src/pages/changes/utils/conflicts.ts");
  const parts = conflictParts("context\n<<<<<<< ours\n<script>ours</script>\n=======\ntheirs\n>>>>>>> incoming\n");
  const { conflictLabels, composeConflictLines, changedSpan, markHtml } = await server.ssrLoadModule(
    "/src/pages/changes/utils/conflicts.ts",
  );
  assert.deepEqual(conflictLabels(parts), { ours: "ours", theirs: "incoming" });
  assert.deepEqual(
    composeConflictLines(parts, { 1: { ours: [0], theirs: [0] } }).map((line) => line.source),
    ["context", "ours", "theirs"],
  );
  assert.deepEqual(
    composeConflictLines(parts, { 1: { ours: [0], theirs: [0], theirsFirst: true } }).map((line) => line.source),
    ["context", "theirs", "ours"],
  );
  assert.deepEqual(
    composeConflictLines(parts, {}).map((line) => line.source),
    ["context", "conflict", "conflict", "conflict", "conflict", "conflict"],
  );
  assert.deepEqual(changedSpan("const total = 1;\n", "const total = 42;\n"), { start: 14, endA: 15, endB: 16 });
  assert.equal(changedSpan("alpha\n", "omega\n"), null);
  assert.equal(
    markHtml('<span class="k">let</span> a &lt; b', 4, 9, "w"),
    '<span class="k">let</span> <mark class="w">a &lt; b</mark>',
  );
  const html = renderToStaticMarkup(
    createElement(ConflictChoices, {
      parts,
      choices: { 1: { ours: [0], theirs: [] } },
      disabled: false,
      labels: conflictLabels(parts),
      onChange() {},
    }),
  );
  assert.match(html, /<strong>Current<\/strong>/);
  assert.match(html, /<strong>Incoming<\/strong>/);
  assert.match(html, />incoming<\/span>/);
  assert.match(html, /Conflict 1/);
  assert.match(html, /Resolved/);
  // Per side: one "all blocks" box in the pane header, one per block, one per line.
  assert.equal((html.match(/type="checkbox"/g) ?? []).length, 6);
  assert.equal((html.match(/checked=""/g) ?? []).length, 3);
  assert.match(html, /&lt;script&gt;ours&lt;\/script&gt;/);
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /Include line 1 of block 1, version A/);
  const { default: DiffPanel } = await server.ssrLoadModule("/src/pages/changes/components/DiffPanel.tsx");
  const panel = renderToStaticMarkup(
    createElement(DiffPanel, {
      repositoryPath: "/example",
      selection: { group: "conflicts", path: "file" },
      refreshRevision: 0,
      mode: "split",
      operation: { current: false },
      externalBusy: false,
      onBusyChange() {},
      onRefresh() {},
      onModeChange() {},
      onClose() {},
      maximized: false,
      onToggleMaximize() {},
    }),
  );
  assert.match(panel, /Resolve conflict/);
});

test("with nothing staged the commit button says it stages everything", async () => {
  const { default: CommitForm } = await server.ssrLoadModule("/src/pages/changes/components/CommitForm.tsx");
  const html = renderToStaticMarkup(
    createElement(CommitForm, {
      branch: "main",
      staged: 0,
      unstaged: 2,
      conflicts: 0,
      pending: false,
      loading: false,
      onCommit: async () => {},
    }),
  );
  assert.match(html, /class="create-commit"[^>]*disabled=""[^>]*>.*Stage all and commit/);
  assert(html.includes('class="commit-ready-hint">Enter a summary</p>'));
  const ready = renderToStaticMarkup(
    createElement(CommitForm, {
      branch: "main",
      staged: 2,
      unstaged: 0,
      conflicts: 0,
      pending: false,
      loading: false,
      onCommit: async () => {},
    }),
  );
  assert.match(ready, /<\/svg>Commit<kbd aria-hidden="true">/);
  assert.doesNotMatch(ready, /staged file/);
});

test("commit options sit in one menu and the ones that are on stay in sight", async () => {
  const { default: CommitForm } = await server.ssrLoadModule("/src/pages/changes/components/CommitForm.tsx");
  const { CommitOptions, CommitOptionItems } = await server.ssrLoadModule(
    "/src/pages/changes/components/CommitOptions.tsx",
  );
  const form = renderToStaticMarkup(
    createElement(CommitForm, {
      branch: "main",
      staged: 1,
      conflicts: 0,
      pending: false,
      loading: false,
      onCommit: async () => {},
    }),
  );
  assert.match(form, /class="commit-options-button"[^>]*aria-expanded="false"/);
  assert.doesNotMatch(form, /commit-option-chip/);
  const options = [
    { id: "amend", label: "Amend last commit", short: "Amend", hint: "a", checked: true },
    { id: "hooks", label: "Skip hooks", hint: "h", checked: false },
    { id: "signed", label: "Signed commit", hint: "WIP", checked: false, disabled: true },
  ];
  const row = renderToStaticMarkup(createElement(CommitOptions, { options }));
  assert.equal(row.match(/commit-option-chip/g).length, 1);
  assert.match(row, /aria-label="Turn off: Amend last commit"[^>]*>Amend</);
  const items = renderToStaticMarkup(createElement(CommitOptionItems, { options, onToggle() {} }));
  assert.equal(items.match(/role="menuitemcheckbox"/g).length, 3);
  assert.match(items, /aria-checked="true"[^>]*>.*?Amend last commit/);
  assert.match(items, /aria-checked="false" disabled=""[^>]*>(?:(?!<button).)*Signed commit/);
});

test("the sparkle button generates a message only when there is something to commit", async () => {
  const { default: CommitForm } = await server.ssrLoadModule("/src/pages/changes/components/CommitForm.tsx");
  const render = (overrides) =>
    renderToStaticMarkup(
      createElement(CommitForm, {
        branch: "main",
        staged: 0,
        unstaged: 0,
        conflicts: 0,
        pending: false,
        loading: false,
        onCommit: async () => {},
        ...overrides,
      }),
    );
  for (const changes of [{ staged: 1 }, { unstaged: 2 }])
    assert.match(
      render(changes),
      /<button type="button" class="generate-message" aria-label="Generate commit message"[^>]*>/,
    );
  for (const blocked of [{}, { staged: 1, conflicts: 1 }, { staged: 1, pending: true }])
    assert.match(render(blocked), /<button type="button" class="generate-message" disabled=""/);
});

test("commit guidance explains the next step in both languages without relying on hover", async () => {
  const { default: CommitForm } = await server.ssrLoadModule("/src/pages/changes/components/CommitForm.tsx");
  const { I18nProvider } = await server.ssrLoadModule("/src/core/i18n/i18n.tsx");
  for (const [language, cases] of [
    [
      "vi",
      [
        [{ staged: 0 }, "Stage file trước"],
        [{ staged: 1 }, "Nhập tóm tắt"],
        [{ conflicts: 1 }, "Giải quyết xung đột trước khi commit"],
        [{ loading: true }, "Chờ làm mới xong"],
        [{ pending: true }, "Đang tạo commit…"],
      ],
    ],
    [
      "en",
      [
        [{ staged: 0 }, "Stage files first"],
        [{ staged: 1 }, "Enter a summary"],
      ],
    ],
  ]) {
    for (const [overrides, expected] of cases) {
      const html = renderToStaticMarkup(
        createElement(
          I18nProvider,
          { initialLanguage: language },
          createElement(CommitForm, {
            branch: "main",
            staged: 0,
            conflicts: 0,
            pending: false,
            loading: false,
            onCommit: async () => {},
            ...overrides,
          }),
        ),
      );
      assert(html.includes(`class="commit-ready-hint">${expected}</p>`));
      assert.match(html, /aria-describedby="([^"]+)-commit-summary-count \1-commit-ready-hint"/);
    }
  }
});

test("main account selector displays the actual identity and keeps it visible after removing a saved profile", async () => {
  const { default: GitAccountSelector } = await server.ssrLoadModule(
    "/src/pages/settings/components/GitAccountSelector.tsx",
  );
  const { default: GitAccountSettings } = await server.ssrLoadModule(
    "/src/pages/settings/components/GitAccountSettings.tsx",
  );
  const accounts = [
    { id: "personal", name: "Personal", email: "personal@example.test", sshKeyPath: "/keys/personal" },
    { id: "work", name: "Company", email: "work@example.test", sshKeyPath: "/keys/work" },
  ];
  const props = { accounts, current: accounts[1], disabled: false, onSelect() {} };
  const html = renderToStaticMarkup(createElement(GitAccountSelector, props));
  assert.match(html, /Current account: Company, work@example.test/);
  assert.equal((html.match(/aria-pressed="true"/g) ?? []).length, 1);
  assert.match(html, /Restore previous configuration/);
  const removed = renderToStaticMarkup(createElement(GitAccountSelector, { ...props, accounts: [] }));
  assert.match(removed, /<strong>Company<\/strong><small>work@example.test<\/small>/);
  const settings = renderToStaticMarkup(
    createElement(GitAccountSettings, { accounts, current: accounts[1], onChange() {} }),
  );
  assert.match(settings, /In use in this repository/);
  assert.match(settings, /class="account-in-use"/);
  assert.doesNotMatch(settings, /Default Git identity|<input/);
});

test("OpenRouter asks for a key in a password field and hides the reasoning row", async () => {
  const { default: ThemeSettings } = await server.ssrLoadModule("/src/app/ThemeSettings.tsx");
  const props = {
    open: false,
    onClose() {},
    selected: "forktail",
    onChange() {},
    editorPreferences: {
      syntaxHighlighting: true,
      lineNumbers: true,
      fontFamily: "JetBrains Mono",
      fontSize: 12,
      tabWidth: 4,
      wordWrap: false,
    },
    onEditorPreferencesChange() {},
  };
  const storage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  try {
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        getItem(key) {
          return key === "forktail.aiProvider" ? "openrouter" : null;
        },
      },
    });
    const html = renderToStaticMarkup(createElement(ThemeSettings, { ...props, initialSection: "git" }));
    const shown = [...html.matchAll(/data-setting="([^"]+)"/g)].map((match) => match[1]);
    assert.deepEqual(shown, [
      "auto-fetch",
      "auto-prune",
      "skip-hooks",
      "push-suggestions",
      "stash-reminder",
      "large-file",
      "git-aiProvider",
      "git-aiOpenrouterKey",
      "git-aiModel",
      "commit-message-prompt",
      "commit-explanation-prompt",
      "commit-explanation-cache",
    ]);
    // The key is typed into a password field and never rendered back.
    assert.match(html, /<input type="password"[^>]*aria-label="OpenRouter API key"/);
    assert.match(html, /value=""/);
    assert.doesNotMatch(html, /sk-or-v1-[A-Za-z0-9]{8}/);
    assert.match(html, />Save</);
    assert.match(html, />Remove</);
    // OpenRouter has no reasoning-effort parameter, so the row is gone.
    assert.doesNotMatch(html, /data-setting="git-aiReasoning"/);
  } finally {
    if (storage) Object.defineProperty(globalThis, "localStorage", storage);
    else delete globalThis.localStorage;
  }
});

test("Antigravity can be selected and uses the model picker without a separate effort or key", async () => {
  const { default: ThemeSettings } = await server.ssrLoadModule("/src/app/ThemeSettings.tsx");
  const { aiProviders } = await server.ssrLoadModule("/src/core/preferences/git-preferences.ts");
  assert.deepEqual(
    aiProviders.map((provider) => provider.id),
    ["codex", "claude", "openrouter", "antigravity"],
  );
  const props = {
    open: false,
    onClose() {},
    selected: "forktail",
    onChange() {},
    editorPreferences: {
      syntaxHighlighting: true,
      lineNumbers: true,
      fontFamily: "JetBrains Mono",
      fontSize: 12,
      tabWidth: 4,
      wordWrap: false,
    },
    onEditorPreferencesChange() {},
  };
  const storage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  try {
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        getItem(key) {
          return key === "forktail.aiProvider" ? "antigravity" : null;
        },
      },
    });
    const html = renderToStaticMarkup(createElement(ThemeSettings, { ...props, initialSection: "git" }));
    assert.match(html, /<option value="antigravity" selected="">Antigravity<\/option>/);
    assert.match(html, /data-setting="git-aiModel"/);
    assert.doesNotMatch(html, /data-setting="git-ai(?:OpenrouterKey|Reasoning)"/);
  } finally {
    if (storage) Object.defineProperty(globalThis, "localStorage", storage);
    else delete globalThis.localStorage;
  }
});

test("Claude Code can be selected, keeps the effort row and asks for no key", async () => {
  const { default: ThemeSettings } = await server.ssrLoadModule("/src/app/ThemeSettings.tsx");
  const props = {
    open: false,
    onClose() {},
    selected: "forktail",
    onChange() {},
    editorPreferences: {
      syntaxHighlighting: true,
      lineNumbers: true,
      fontFamily: "JetBrains Mono",
      fontSize: 12,
      tabWidth: 4,
      wordWrap: false,
    },
    onEditorPreferencesChange() {},
  };
  const storage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  try {
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        getItem(key) {
          return key === "forktail.aiProvider" ? "claude" : null;
        },
      },
    });
    const html = renderToStaticMarkup(createElement(ThemeSettings, { ...props, initialSection: "git" }));
    assert.match(html, /<option value="claude" selected="">Claude Code<\/option>/);
    assert.match(html, /data-setting="git-aiModel"/);
    assert.match(html, /data-setting="git-aiReasoning"/);
    assert.doesNotMatch(html, /data-setting="git-aiOpenrouterKey"/);
  } finally {
    if (storage) Object.defineProperty(globalThis, "localStorage", storage);
    else delete globalThis.localStorage;
  }
});

test("Codex keeps the reasoning row and asks for no key", async () => {
  const { default: ThemeSettings } = await server.ssrLoadModule("/src/app/ThemeSettings.tsx");
  const props = {
    open: false,
    onClose() {},
    selected: "forktail",
    onChange() {},
    editorPreferences: {
      syntaxHighlighting: true,
      lineNumbers: true,
      fontFamily: "JetBrains Mono",
      fontSize: 12,
      tabWidth: 4,
      wordWrap: false,
    },
    onEditorPreferencesChange() {},
  };
  const storage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  try {
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        getItem() {
          return null;
        },
      },
    });
    const html = renderToStaticMarkup(createElement(ThemeSettings, { ...props, initialSection: "git" }));
    assert.match(html, /data-setting="git-aiReasoning"/);
    assert.doesNotMatch(html, /data-setting="git-aiOpenrouterKey"/);
    assert.doesNotMatch(html, /type="password"/);
  } finally {
    if (storage) Object.defineProperty(globalThis, "localStorage", storage);
    else delete globalThis.localStorage;
  }
});

test("resetting the AI provider also clears the model and reasoning", async () => {
  const { default: ThemeSettings } = await server.ssrLoadModule("/src/app/ThemeSettings.tsx");
  const { gitPreferences, setGitPreferences, defaultGitPreferences } = await server.ssrLoadModule(
    "/src/core/preferences/git-preferences.ts",
  );
  const props = {
    open: false,
    onClose() {},
    selected: "forktail",
    onChange() {},
    editorPreferences: {
      syntaxHighlighting: true,
      lineNumbers: true,
      fontFamily: "JetBrains Mono",
      fontSize: 12,
      tabWidth: 4,
      wordWrap: false,
    },
    onEditorPreferencesChange() {},
  };
  const storage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const saved = new Map();
  try {
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        getItem: (key) => saved.get(key) ?? null,
        setItem: (key, value) => saved.set(key, String(value)),
        removeItem: (key) => saved.delete(key),
      },
    });
    // An OpenRouter model left behind would be rejected by Codex, which does not allow the slash.
    setGitPreferences({ aiProvider: "openrouter", aiModel: "anthropic/claude-sonnet-4.5", aiReasoning: "high" });
    const html = renderToStaticMarkup(createElement(ThemeSettings, { ...props, initialSection: "git" }));
    assert.match(html, /class="icon-button setting-reset"/);
    assert.match(html, /aria-label="Reset AI for commit messages to default"/);
    // The reset handler must clear the model too, not only the provider.
    const source = readFileSync(new URL("../app/ThemeSettings.tsx", import.meta.url), "utf8");
    assert.match(
      source,
      /key === "aiProvider"\s*\? \{ aiProvider: defaultGitPreferences\.aiProvider, aiModel: "", aiReasoning: "" \}/,
    );
    setGitPreferences({ aiProvider: defaultGitPreferences.aiProvider, aiModel: "", aiReasoning: "" });
    assert.equal(gitPreferences().aiModel, "");
  } finally {
    if (storage) Object.defineProperty(globalThis, "localStorage", storage);
    else delete globalThis.localStorage;
  }
});

test("OpenRouter backend errors are translated in both languages", async () => {
  const { catalogs } = await server.ssrLoadModule("/src/core/i18n/i18n.tsx");
  const keys = [
    "openrouterMissingKey",
    "openrouterUnauthorized",
    "openrouterCredit",
    "openrouterRateLimited",
    "openrouterUnknownModel",
    "openrouterStatus",
    "openrouterNetwork",
    "openrouterRead",
    "openrouterInvalidRequest",
    "openrouterUnrecognized",
    "openrouterEmptyReply",
    "openrouterModelsFailed",
    "keychainUnavailable",
    "keychainRead",
    "keychainWrite",
    "keychainDelete",
    "keyEmpty",
    "keyInvalid",
  ];
  for (const key of keys) {
    const id = `commitMessage.error.${key}`;
    assert.ok(catalogs.vi[id], `missing vi: ${id}`);
    assert.ok(catalogs.en[id], `missing en: ${id}`);
    assert.notEqual(catalogs.vi[id], catalogs.en[id], `untranslated: ${id}`);
  }
  // The backend sends these keys, so message() translates them in either language.
  const rust = readFileSync(new URL("../../src-tauri/src/commit_message.rs", import.meta.url), "utf8");
  for (const key of [
    "openrouterMissingKey",
    "openrouterUnauthorized",
    "openrouterCredit",
    "openrouterRateLimited",
    "openrouterUnknownModel",
    "openrouterStatus",
    "openrouterNetwork",
    "openrouterRead",
    "openrouterInvalidRequest",
    "openrouterUnrecognized",
    "openrouterEmptyReply",
    "openrouterModelsFailed",
  ]) {
    assert.ok(
      rust.includes(`app_error!("commitMessage.error.${key}"`),
      `Rust does not send commitMessage.error.${key}`,
    );
  }
});

test("the AI model picker is a searchable list, not a plain select", async () => {
  const { SearchSelect } = await server.ssrLoadModule("/src/core/components/select/SearchSelect.tsx");
  const options = [
    { value: "", label: "OpenRouter default" },
    { value: "anthropic/claude-sonnet-4.5", label: "Claude Sonnet 4.5", description: "anthropic/claude-sonnet-4.5" },
    { value: "openrouter/auto", label: "Auto", description: "openrouter/auto" },
  ];
  const closed = renderToStaticMarkup(
    createElement(SearchSelect, {
      label: "Model",
      value: "openrouter/auto",
      options,
      placeholder: "Search…",
      emptyLabel: "Default",
      noResultsLabel: "No model found.",
      onChange() {},
    }),
  );
  // Closed: a trigger showing the current choice, no listbox yet.
  assert.match(closed, /class="search-select-trigger"[^>]*aria-haspopup="listbox"[^>]*aria-expanded="false"/);
  assert.match(closed, />Auto</);
  assert.doesNotMatch(closed, /role="listbox"/);
  assert.doesNotMatch(closed, /<select/);
  // The trigger is labelled for assistive technology.
  assert.match(closed, /aria-label="Model"/);
  // A disabled picker (no models loaded) must not open, and an unknown value falls back to the
  // empty label instead of rendering nothing.
  const disabled = renderToStaticMarkup(
    createElement(SearchSelect, {
      label: "Model",
      value: "missing/model",
      options,
      placeholder: "Search…",
      emptyLabel: "Default",
      noResultsLabel: "No model found.",
      onChange() {},
      disabled: true,
    }),
  );
  assert.match(disabled, /class="search-select-trigger"[^>]*disabled/);
  assert.match(disabled, /search-select-placeholder[^>]*>Default</);
});

test("the model picker shows a no-results message, not the default label", async () => {
  const { SearchSelect } = await server.ssrLoadModule("/src/core/components/select/SearchSelect.tsx");
  const options = [
    { value: "", label: "OpenRouter default" },
    { value: "openrouter/auto", label: "Auto" },
  ];
  // The empty label names the default choice; it must not double as the "nothing matched" text.
  const html = renderToStaticMarkup(
    createElement(SearchSelect, {
      label: "Model",
      value: "",
      options,
      placeholder: "Search…",
      emptyLabel: "OpenRouter default",
      noResultsLabel: "No model found.",
      onChange() {},
    }),
  );
  assert.match(html, /search-select-value[^>]*>OpenRouter default</);
  assert.doesNotMatch(html, /search-select-empty/);
  const source = readFileSync(new URL("../core/components/select/SearchSelect.tsx", import.meta.url), "utf8");
  assert.match(source, /search-select-empty">\{noResultsLabel\}/);
  assert.doesNotMatch(source, /search-select-empty">\s*\{emptyLabel\}/);
});

test("the palette offers blame and history even without a selected file", async () => {
  const { default: RepositoryWorkspace } = await server.ssrLoadModule("/src/app/RepositoryWorkspace.tsx");
  const props = {
    repositoryPath: "/example",
    repositoryName: "example",
    initialBranch: "main",
    gitDir: "/example/.git",
    bare: false,
    refreshRevision: 0,
    onRefresh() {},
    onOpen() {},
    editorPreferences: {
      syntaxHighlighting: true,
      lineNumbers: true,
      fontFamily: "JetBrains Mono",
      fontSize: 12,
      tabWidth: 4,
      wordWrap: false,
    },
    onEditorPreferencesChange() {},
  };
  const html = renderToStaticMarkup(createElement(RepositoryWorkspace, props));
  // The commands are built inside the component, so check the source: they must not be gated on
  // a selection any more, and must open the picker when nothing is selected.
  const source = readFileSync(new URL("../app/RepositoryWorkspace.tsx", import.meta.url), "utf8");
  assert.match(
    source,
    /id: `file:\$\{view\}`[^}]*run: \(\) => \{\s*if \(diffSelection\) setHistoryRequest\(\{ path: diffSelection\.path, view \}\);\s*else setFilePicker\(view\);\s*\}/,
  );
  assert.doesNotMatch(source, /id: `file:\$\{view\}`[^}]*disabled: !diffSelection/);
  assert.match(source, /filePicker && \(?\s*<FilePickerDialog/);
  // A picked file has no local changes to diff, so it is read at a revision: selecting it in a
  // worktree group would be dropped by the next refresh.
  assert.match(
    source,
    /else\s+setRevisionFile\(\{ path, revision: history\?\.refs\.find\(\(ref\) => ref\.kind === "head"\)\?\.target \?\? "HEAD" \}\)/,
  );
  assert.match(source, /commitId=\{selectedCommit \?\? revisionFile\?\.revision\}/);
  // The Diff tab reads the commit's own changes, which a file picked from the palette is not part of.
  assert.match(source, /diffEnabled=\{!revisionFile\}/);
  assert.match(html, /class="workspace-history"/);
});

test("a file opened at a revision hides the diff tab and explains why", async () => {
  const { default: DiffPanel } = await server.ssrLoadModule("/src/pages/changes/components/DiffPanel.tsx");
  const { I18nProvider } = await server.ssrLoadModule("/src/core/i18n/i18n.tsx");
  const props = {
    repositoryPath: "/example",
    selection: { group: "staged", path: "src/App.tsx" },
    commitId: "abcdef1234567890",
    refreshRevision: 0,
    mode: "hunk",
    onModeChange() {},
    onClose() {},
    maximized: false,
    onToggleMaximize() {},
    operation: { current: false },
    externalBusy: false,
    onBusyChange() {},
    onRefresh() {},
    onIgnoreWhitespaceChange() {},
  };
  for (const language of ["vi", "en"]) {
    const html = renderToStaticMarkup(
      createElement(
        I18nProvider,
        { initialLanguage: language },
        createElement(DiffPanel, { ...props, diffEnabled: false }),
      ),
    );
    // The Diff tab is disabled and carries the reason; Code and Preview stay available.
    assert.match(html, /<button[^>]*disabled=""[^>]*title="[^"]*revision[^"]*"[^>]*>Diff<\/button>/);
    assert.match(
      html,
      language === "vi"
        ? /<button aria-pressed="false">Mã nguồn<\/button>/
        : /<button aria-pressed="false">Code<\/button>/,
    );
    assert.match(
      html,
      language === "vi"
        ? /<button aria-pressed="false">Xem trước<\/button>/
        : /<button aria-pressed="false">Preview<\/button>/,
    );
  }
  // Without the flag the Diff tab is the default view again.
  const normal = renderToStaticMarkup(
    createElement(I18nProvider, { initialLanguage: "en" }, createElement(DiffPanel, props)),
  );
  assert.match(normal, /<button[^>]*aria-pressed="true"[^>]*>Diff<\/button>/);
});

test("the file picker search field is a row that overrides the dialog input styles", () => {
  // `.git-dialog label` and `.git-dialog input:not(...)` are more specific than a bare class, so
  // the field must win against them or it renders as a stacked, overflowing block.
  const css = readFileSync(new URL("../pages/changes/components/FilePickerDialog.css", import.meta.url), "utf8");
  assert.match(css, /\.git-dialog \.file-picker-filter \{[^}]*flex-direction: row/);
  assert.match(
    css,
    /\.git-dialog \.file-picker-filter input:not\(\[type="radio"\], \[type="checkbox"\]\) \{[^}]*flex: 1 1 0/,
  );
  assert.match(
    css,
    /\.git-dialog \.file-picker-filter input:not\(\[type="radio"\], \[type="checkbox"\]\) \{[^}]*width: auto/,
  );
  assert.doesNotMatch(css, /^\.file-picker-filter \{/m);
});

test("the file picker searches tracked files and shows the revision", async () => {
  const { FilePickerDialog } = await server.ssrLoadModule("/src/pages/changes/components/FilePickerDialog.tsx");
  const { I18nProvider } = await server.ssrLoadModule("/src/core/i18n/i18n.tsx");
  for (const language of ["vi", "en"]) {
    const html = renderToStaticMarkup(
      createElement(
        I18nProvider,
        { initialLanguage: language },
        createElement(FilePickerDialog, {
          repositoryPath: "/example",
          revision: "abcdef1234567890",
          title: language === "vi" ? "Blame file" : "File blame",
          onPick() {},
          onClose() {},
        }),
      ),
    );
    // The revision being inspected is visible, abbreviated.
    assert.match(html, /abcdef1/);
    assert.match(html, language === "vi" ? /Tìm file theo tên hoặc đường dẫn…/ : /Search a file by name or path…/);
    assert.match(html, /role="combobox"/);
    // While the list loads there is a status message, not an empty listbox.
    assert.match(html, language === "vi" ? /Đang đọc file…/ : /Reading files…/);
    assert.doesNotMatch(html, /role="listbox"/);
  }
  // Without a revision the header says HEAD.
  const head = renderToStaticMarkup(
    createElement(
      I18nProvider,
      { initialLanguage: "en" },
      createElement(FilePickerDialog, {
        repositoryPath: "/example",
        revision: null,
        title: "Blame",
        onPick() {},
        onClose() {},
      }),
    ),
  );
  assert.match(head, /HEAD revision/);
});

test("settings show one section at a time with a selected navigation tab", async () => {
  const { default: ThemeSettings } = await server.ssrLoadModule("/src/app/ThemeSettings.tsx");
  const props = {
    open: false,
    onClose() {},
    selected: "forktail",
    onChange() {},
    editorPreferences: {
      syntaxHighlighting: true,
      lineNumbers: true,
      fontFamily: "JetBrains Mono",
      fontSize: 12,
      tabWidth: 4,
      wordWrap: false,
    },
    onEditorPreferencesChange() {},
  };
  const rows = {
    general: [
      "start-view",
      "language",
      "theme",
      "zoom",
      "extended-logging",
      "diagnostic-log",
      "external-editor",
      "external-terminal",
    ],
    about: ["app-updates", "update-check-interval", "app-environment"],
    layout: ["single-row-header", "group-worktree-tabs", "commit-panel-in-menu"],
    graph: ["compact-graph", "graph-timeSeparators", "graph-hover", "graph-refLinks", "graph-fuseRemotes"],
    editor: [
      "syntax-highlighting",
      "line-numbers",
      "editor-fontFamily",
      "editor-fontSize",
      "editor-tabWidth",
      "editor-wordWrap",
    ],
    git: [
      "auto-fetch",
      "auto-prune",
      "skip-hooks",
      "push-suggestions",
      "stash-reminder",
      "large-file",
      "git-aiProvider",
      "git-aiModel",
      "git-aiReasoning",
      "commit-message-prompt",
      "commit-explanation-prompt",
      "commit-explanation-cache",
    ],
  };
  const all = Object.values(rows).flat();
  for (const section of [...Object.keys(rows), "accounts", "credentials", "gitlab", "review"]) {
    const html = renderToStaticMarkup(createElement(ThemeSettings, { ...props, initialSection: section }));
    assert.equal((html.match(/role="tab"/g) ?? []).length, 10);
    assert.deepEqual(
      [...html.matchAll(/class="settings-nav-group"[^>]*>([^<]+)</g)].map((match) => match[1]),
      ["Whole app", "Repository", "Git"],
    );
    assert.equal((html.match(/aria-selected="true"/g) ?? []).length, 1);
    assert.match(html, new RegExp(`id="settings-tab-${section}"[^>]*aria-selected="true"`));
    assert.match(html, /aria-label="Search settings"/);
    const shown = [...html.matchAll(/data-setting="([^"]+)"/g)].map((match) => match[1]);
    assert.deepEqual(shown, rows[section] ?? [], section);
    assert.equal(html.includes('class="git-account-settings"'), section === "accounts");
    for (const id of all.filter((id) => !shown.includes(id))) assert(!html.includes(`data-setting="${id}"`));
  }
});

test("graph aids are one store shared by the graph menu and settings", async () => {
  const before = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const { default: ThemeSettings } = await server.ssrLoadModule("/src/app/ThemeSettings.tsx");
  const { graphPreferences, setGraphPreferences, readGraphPreferences } = await server.ssrLoadModule(
    "/src/core/preferences/graph-preferences.ts",
  );
  assert.deepEqual(readGraphPreferences('{"hover":false,"refLinks":1}', "false"), {
    hover: false,
    fuseRemotes: true,
    refLinks: true,
    timeSeparators: false,
  });
  const store = new Map();
  try {
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) },
    });
    assert.equal(graphPreferences().hover, true);
    setGraphPreferences({ hover: false });
    assert.equal(store.get("forktail.graphAids"), '{"hover":false,"fuseRemotes":true,"refLinks":true}');
    assert.equal(graphPreferences().hover, false);
    const html = renderToStaticMarkup(
      createElement(ThemeSettings, {
        open: false,
        onClose() {},
        selected: "forktail",
        onChange() {},
        editorPreferences: {
          syntaxHighlighting: true,
          lineNumbers: true,
          fontFamily: "JetBrains Mono",
          fontSize: 12,
          tabWidth: 4,
          wordWrap: false,
        },
        onEditorPreferencesChange() {},
        initialSection: "graph",
      }),
    );
    const row = html.match(/<div class="setting-row[^"]*" data-setting="graph-hover">.*?<\/div>/)[0];
    assert.match(row, /is-modified/);
    assert.doesNotMatch(row, /checked=""/);
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        getItem() {
          throw new Error("blocked");
        },
        setItem() {
          throw new Error("blocked");
        },
      },
    });
    setGraphPreferences({ refLinks: false });
    assert.equal(graphPreferences().refLinks, false);
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: { getItem: () => null, setItem() {} },
    });
    setGraphPreferences({ hover: true, refLinks: true });
  } finally {
    if (before) Object.defineProperty(globalThis, "localStorage", before);
    else delete globalThis.localStorage;
  }
});

test("workspace restores each repository layout independently and collapses sidebar sections by default", async () => {
  const { default: RepositoryWorkspace } = await server.ssrLoadModule("/src/app/RepositoryWorkspace.tsx");
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const saved = JSON.stringify({
    historySize: 66,
    repositorySize: 24,
    detailsSize: 36,
    composerSize: 55,
    sidebarOpen: true,
    sections: { "refs:local": true, "refs:stashes": false },
  });
  try {
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        getItem(key) {
          return key === "forktail.layout:/one" ? saved : null;
        },
      },
    });
    const render = (path) =>
      renderToStaticMarkup(
        createElement(RepositoryWorkspace, {
          repositoryPath: path,
          repositoryName: path,
          initialBranch: "main",
          gitDir: path + "/.git",
          bare: false,
          refreshRevision: 0,
          onRefresh() {},
          onOpen() {},
        }),
      );
    const restored = render("/one");
    assert.match(restored, /--repository-size:24%/);
    assert.match(restored, /--details-size:36%/);
    assert.match(restored, /aria-valuenow="55"/);
    assert.match(restored.match(/<details[^>]*data-layout-section="refs:local"[^>]*>/)[0], / open=/);
    assert.doesNotMatch(restored.match(/<details[^>]*data-layout-section="refs:stashes"[^>]*>/)[0], / open=/);
    const other = render("/two");
    assert.match(other, /--repository-size:18%/);
    // Sidebar sections start collapsed until the user expands them.
    for (const section of ["refs:local", "refs:remote", "refs:stashes", "refs:tags"])
      assert.doesNotMatch(other.match(new RegExp(`<details[^>]*data-layout-section="${section}"[^>]*>`))[0], / open=/);
  } finally {
    if (descriptor) Object.defineProperty(globalThis, "localStorage", descriptor);
    else delete globalThis.localStorage;
  }
});

test("hunk tooltips distinguish staging from deletion and explain that unstage keeps file changes", async () => {
  const { HunkActions } = await server.ssrLoadModule("/src/pages/changes/components/DiffControls.tsx");
  const render = (staged) =>
    renderToStaticMarkup(createElement(HunkActions, { staged, disabled: false, onAction() {} }));
  assert.match(render(false), /title="Include only this block in the next commit"/);
  assert.match(render(false), /title="Delete this block’s changes from the working directory"/);
  assert.match(render(true), /title="Unstage this block, keeping the changes in the file"/);
});

test("branch and tag badges have a dedicated hideable column, including with older saved preferences", async () => {
  const { CommitGraph } = await server.ssrLoadModule("/src/pages/history/components/CommitGraph.tsx");
  const id = "a".repeat(40);
  const history = {
    commits: [{ id, parents: [], subject: "Commit message only", author: "Author", timestamp: 1780000000 }],
    refs: [
      { kind: "local", name: "feature/column", target: id, current: true },
      { kind: "remote", name: "origin/feature/column", target: id, current: false },
      { kind: "tag", name: "v1.0-test", target: id, current: false },
    ],
    wip: { parent: id, staged: 1, unstaged: 0, untracked: 0, conflicts: 0, files: 1 },
    hasMore: false,
  };
  const storage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  try {
    const render = (saved) => {
      Object.defineProperty(globalThis, "localStorage", {
        configurable: true,
        value: {
          getItem() {
            return JSON.stringify(saved);
          },
        },
      });
      return renderToStaticMarkup(
        createElement(CommitGraph, { history, selected: id, onSelect() {}, onWorktree() {} }),
      );
    };
    const html = render({ author: { visible: false } });
    assert.match(html, /data-column="refs"[^>]*aria-haspopup="menu"/);
    assert.match(html, /aria-label="Resize Branch \/ Tag column"/);
    assert.match(
      html,
      /class="commit-refs"[^>]*>[\s\S]*feature\/column[\s\S]*origin\/feature\/column[\s\S]*v1\.0-test(<\/span>){3}<\/div>/,
    );
    assert.doesNotMatch(
      html.match(/<button class="commit-subject commit-select".*?<\/button>/)?.[0] ?? "",
      /ref-badge/,
    );
    const hidden = render({ refs: { visible: false } });
    // The graph node tooltip still names the branch, so only the column markup must disappear.
    assert.doesNotMatch(hidden, /data-column="refs"|commit-refs-column|ref-badge/);
    assert.match(hidden, /Commit message only/);
  } finally {
    if (storage) Object.defineProperty(globalThis, "localStorage", storage);
    else delete globalThis.localStorage;
  }
});

test("native column menu exposes checked states, preserves Commit and resets preferences", async () => {
  const { graphColumns, readGraphColumns, columnMenuItems } = await server.ssrLoadModule(
    "/src/pages/history/utils/graph-columns.ts",
  );
  const columns = readGraphColumns('{"refs":{"visible":false}}');
  const toggled = [];
  let reset = 0;
  const items = columnMenuItems(
    columns,
    (label) => `translated:${label}`,
    (id) => toggled.push(id),
    () => reset++,
  );
  assert.equal(items.length, graphColumns.length + 2);
  const refs = items.find((item) => item.id === "column-refs");
  assert.equal(refs.text, "translated:graph.column.branchTagLabel");
  assert.equal(refs.checked, false);
  assert.equal(refs.enabled, true);
  refs.action();
  const commit = items.find((item) => item.id === "column-commit");
  assert.equal(commit.checked, true);
  assert.equal(commit.enabled, false);
  commit.action();
  assert.deepEqual(toggled, ["refs"]);
  assert.equal(items[items.length - 2].item, "Separator");
  items[items.length - 1].action();
  assert.equal(reset, 1);
});

test("merge symbols identify two-parent and octopus commits while multi-parent stashes retain their marker", async () => {
  const { CommitGraph } = await server.ssrLoadModule("/src/pages/history/components/CommitGraph.tsx");
  const commit = (id, parents) => ({ id, parents, subject: id, author: "Test", timestamp: 1780000000 });
  const history = {
    commits: [
      commit("stash", ["merge", "base"]),
      commit("octopus", ["merge", "base", "other"]),
      commit("merge", ["base", "other"]),
      commit("base", []),
      commit("other", []),
    ],
    refs: [{ kind: "stash", name: "stash@{0}", target: "stash", current: false }],
    wip: { parent: "merge", staged: 1, unstaged: 0, untracked: 0, conflicts: 0, files: 1 },
    hasMore: false,
  };
  const html = renderToStaticMarkup(
    createElement(CommitGraph, { history, selected: "merge", onSelect() {}, onCreateBranch() {} }),
  );
  assert.equal((html.match(/class="graph-merge-node"/g) ?? []).length, 2);
  assert.equal((html.match(/#git-merge"/g) ?? []).length, 2);
  assert.equal((html.match(/class="graph-stash-node"/g) ?? []).length, 1);
  assert.match(html, /<circle[^>]*r="6"[^>]*stroke-dasharray="3 2"/);
  assert.equal((html.match(/class="graph-merge-node"[\s\S]*?<circle r="7"/g) ?? []).length, 2);
});

test("column order restores valid preferences and reorders without losing hidden columns", async () => {
  const { readGraphColumnOrder, reorderGraphColumns } = await server.ssrLoadModule(
    "/src/pages/history/utils/graph-columns.ts",
  );
  const defaults = ["graph", "refs", "commit", "author", "sha", "date"];
  for (const raw of [null, "{broken", "{}", "null", "42", '"refs"'])
    assert.deepEqual(readGraphColumnOrder(raw), defaults);
  assert.deepEqual(readGraphColumnOrder('["refs","missing","refs","date",{},null]'), [
    "refs",
    "date",
    "graph",
    "commit",
    "author",
    "sha",
  ]);
  const source = [...defaults];
  assert.deepEqual(reorderGraphColumns(source, "refs", "date", true), [
    "graph",
    "commit",
    "author",
    "sha",
    "date",
    "refs",
  ]);
  assert.deepEqual(reorderGraphColumns(source, "date", "graph", false), [
    "date",
    "graph",
    "refs",
    "commit",
    "author",
    "sha",
  ]);
  assert.deepEqual(reorderGraphColumns(source, "refs", "sha", false), [
    "graph",
    "commit",
    "author",
    "refs",
    "sha",
    "date",
  ]);
  assert.deepEqual(reorderGraphColumns(source, "graph", "refs", true), [
    "refs",
    "graph",
    "commit",
    "author",
    "sha",
    "date",
  ]);
  assert.deepEqual(reorderGraphColumns(source, "refs", "refs", true), source);
  assert.deepEqual(source, defaults);
});

test("long histories render only the rows near the viewport plus spacer rows", async () => {
  const { CommitGraph } = await server.ssrLoadModule("/src/pages/history/components/CommitGraph.tsx");
  const commits = Array.from({ length: 500 }, (_, index) => ({
    id: `c${index}`,
    parents: index < 499 ? [`c${index + 1}`] : [],
    subject: `Commit ${index}`,
    author: "Author",
    timestamp: 1780000000 - index,
  }));
  const html = renderToStaticMarkup(
    createElement(CommitGraph, {
      history: { commits, refs: [], wip: null, hasMore: false },
      selected: null,
      onSelect() {},
    }),
  );
  assert.equal((html.match(/data-node="/g) ?? []).length, 80);
  assert.match(html, /class="graph-cell" rowSpan="80"/i);
  assert.match(html, /class="graph-spacer" aria-hidden="true"><td colSpan="\d+" style="height:15120px"/i);
  assert.equal((html.match(/<circle /g) ?? []).length, 80);
  assert.match(html, /Commit 79</);
  assert.doesNotMatch(html, /Commit 80</);
});

test("saved column order aligns headers and body cells with the spanning graph moved to the end", async () => {
  const { CommitGraph } = await server.ssrLoadModule("/src/pages/history/components/CommitGraph.tsx");
  const history = {
    commits: [
      { id: "a", parents: ["b"], subject: "First", author: "Author", timestamp: 1780000000 },
      { id: "b", parents: [], subject: "Second", author: "Author", timestamp: 1780000000 },
    ],
    refs: [{ kind: "local", name: "main", target: "a", current: true }],
    wip: null,
    hasMore: false,
  };
  const storage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  try {
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        getItem(key) {
          return key.startsWith("forktail.graphColumnOrder:")
            ? '["sha","date","refs","author","commit","graph"]'
            : '{"author":{"visible":false}}';
        },
      },
    });
    const html = renderToStaticMarkup(
      createElement(CommitGraph, { repositoryPath: "/example", history, selected: null, onSelect() {} }),
    );
    const columns = (text) => [...text.matchAll(/data-column="([^"]+)"/g)].map((match) => match[1]);
    assert.deepEqual(columns(html.match(/<thead.*?<\/thead>/)[0]), ["sha", "date", "refs", "commit", "graph"]);
    const rows = html.match(/<tbody>([\s\S]*?)<\/tbody>/)[1].match(/<tr[\s\S]*?<\/tr>/g);
    assert.deepEqual(columns(rows[0]), ["sha", "date", "refs", "commit", "graph"]);
    assert.deepEqual(columns(rows[1]), ["sha", "date", "refs", "commit"]);
    assert.equal((html.match(/class="graph-cell" rowSpan="2"/gi) ?? []).length, 1);
    assert.match(html, /aria-keyshortcuts="Alt\+ArrowLeft Alt\+ArrowRight"/);
    assert.match(html, /First/);
    assert.match(html, /Second/);
  } finally {
    if (storage) Object.defineProperty(globalThis, "localStorage", storage);
    else delete globalThis.localStorage;
  }
});

test("graph emphasis preserves mainline, selected commits and stash markers while dimming side branches", async () => {
  const { CommitGraph } = await server.ssrLoadModule("/src/pages/history/components/CommitGraph.tsx");
  const commit = (id, parents) => ({ id, parents, subject: `Message ${id}`, author: "Author", timestamp: 1780000000 });
  const history = {
    commits: [
      commit("head", ["base", "side"]),
      commit("stash", ["base"]),
      commit("side", ["base"]),
      commit("base", []),
    ],
    refs: [
      { kind: "local", name: "working-branch", target: "head", current: true },
      { kind: "head", name: "HEAD", target: "head", current: false },
      { kind: "stash", name: "stash@{0}", target: "stash", current: false },
    ],
    wip: { parent: "head", staged: 1, unstaged: 0, untracked: 0, conflicts: 0, files: 1 },
    hasMore: false,
  };
  const render = (selected) => renderToStaticMarkup(createElement(CommitGraph, { history, selected, onSelect() {} }));
  const normal = render(null);
  const edges = (html) =>
    [...html.matchAll(/<path[^>]*stroke-width="2" fill="none" opacity="([^"]+)"/g)].map((match) => match[1]);
  assert.deepEqual(edges(normal), ["1", "1", "0.8", "0.8", "0.8"]);
  assert.match(normal, /class="graph-merge-node" opacity="1"/);
  assert.match(normal, /class="graph-stash-node" opacity="0.8"/);
  const circles = (html) => [...html.matchAll(/<circle opacity="([^"]+)"/g)].map((match) => match[1]);
  assert.deepEqual(circles(normal), ["1", "0.8", "1"]);
  const selected = render("side");
  assert.deepEqual(circles(selected), ["1", "1", "1"]);
  assert.deepEqual(edges(selected), edges(normal));
  assert.match(selected, /Message side/);
  const unavailable = renderToStaticMarkup(
    createElement(CommitGraph, {
      history: { ...history, refs: [{ kind: "head", name: "HEAD", target: "off-page", current: false }] },
      selected: null,
      onSelect() {},
    }),
  );
  assert(edges(unavailable).every((opacity) => opacity === "1"));
});

test("compact workspace keeps primary actions visible and secondary actions in the repository menu", async () => {
  const { default: RepositoryWorkspace } = await server.ssrLoadModule("/src/app/RepositoryWorkspace.tsx");
  const html = renderToStaticMarkup(
    createElement(RepositoryWorkspace, {
      repositoryPath: "/example",
      repositoryName: "example",
      initialBranch: "main",
      gitDir: "/example/.git",
      bare: false,
      refreshRevision: 0,
      onRefresh() {},
      onOpen() {},
    }),
  );
  const toolbar = html.slice(html.indexOf("git-actions-toolbar"), html.indexOf("repository-content"));
  assert.match(toolbar, /aria-label="Current branch: main"/);
  assert.doesNotMatch(toolbar, /class="repository-switch"/);
  const primary = toolbar.slice(0, toolbar.indexOf('class="repo-metadata"'));
  for (const label of ['class="pull-trigger"', 'class="push-trigger"', 'class="stash-toolbar"'])
    assert(primary.includes(label));
  assert.doesNotMatch(primary, /class="action-trigger"|>Fetch<|>Merge</);
  assert.match(toolbar, /aria-label="More repository actions"/);
  assert.match(toolbar, /class="action-trigger"/);
  assert.match(toolbar, /Create branch/);
});

test("compact application chrome keeps language in settings and removes inactive global controls", async () => {
  const { default: App } = await server.ssrLoadModule("/src/app/App.tsx");
  const html = renderToStaticMarkup(createElement(App));
  const header = html.match(/<header class="app-header"[^>]*>(.*?)<\/header>/)[1];
  assert.doesNotMatch(header, /brand-mark/);
  assert.match(header, /class="icon-button open-repository"/);
  assert.doesNotMatch(header, /language-selector|global-search|wip-control|⌘ K/);
  assert.match(html, /data-setting="language"/);
  assert.match(html, /<button type="button" lang="en" aria-pressed="true">English<\/button>/);
  assert.match(html, /<button type="button" lang="vi" aria-pressed="false">Tiếng Việt<\/button>/);
  assert.doesNotMatch(html, /lang="it"/);
});

test("multiple mounted repository workspaces have distinct control IDs and associated labels", async () => {
  const { default: RepositoryWorkspace } = await server.ssrLoadModule("/src/app/RepositoryWorkspace.tsx");
  const workspace = (path) =>
    createElement(RepositoryWorkspace, {
      key: path,
      repositoryPath: path,
      repositoryName: path,
      initialBranch: "main",
      gitDir: `${path}/.git`,
      bare: false,
      refreshRevision: 0,
      onRefresh() {},
      onOpen() {},
      active: path === "/one",
    });
  const html = renderToStaticMarkup(createElement("div", null, workspace("/one"), workspace("/two")));
  const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((match) => match[1]);
  assert.equal(new Set(ids).size, ids.length);
  const labels = [...html.matchAll(/for="([^"]+)"/g)].map((match) => match[1]);
  for (const label of labels) assert(ids.includes(label), `Missing label target ${label}`);
  assert.equal((html.match(/class="commit-form"/g) ?? []).length, 2);
  assert.equal((html.match(/class="diff-panel"/g) ?? []).length, 0);
});

test("repository tabs expose independent panels, selected state and guarded close controls", async () => {
  const { default: RepositoryTabs } = await server.ssrLoadModule(
    "/src/pages/repositories/components/RepositoryTabs.tsx",
  );
  const tabs = ["/one", "/two"].map((path) => ({
    repository: { path, name: path.slice(1), gitDir: `${path}/.git`, branch: "main", head: null, bare: false },
    revision: 0,
  }));
  const html = renderToStaticMarkup(
    createElement(RepositoryTabs, {
      tabs,
      activePath: "/two",
      showOpen: false,
      busy: false,
      busyPaths: new Set(["/one"]),
      onSelect() {},
      onClose() {},
    }),
  );
  assert.equal((html.match(/role="tab"/g) ?? []).length, 2);
  assert.match(
    html,
    /id="repository-tab-0"[^>]*aria-selected="false" aria-controls="repository-panel-0" tabindex="-1"/,
  );
  assert.match(html, /id="repository-tab-1"[^>]*aria-selected="true" aria-controls="repository-panel-1" tabindex="0"/);
  assert.match(html, /class="icon-button close-repository-tab"[^>]*disabled="" aria-label="Close repository one"/);
  assert.match(html, /class="icon-button close-repository-tab" tabindex="0" aria-label="Close repository two"/);
});

test("repository tab strip converts vertical wheel scrolling and detects horizontal overflow", async () => {
  const { tabWheelDelta, tabScrollOverflow } = await server.ssrLoadModule(
    "/src/pages/repositories/components/RepositoryTabs.tsx",
  );
  assert.equal(tabWheelDelta({ deltaX: 0, deltaY: 120, deltaMode: 0 }, 500), 120);
  assert.equal(tabWheelDelta({ deltaX: 0, deltaY: -3, deltaMode: 1 }, 500), -72);
  assert.equal(tabWheelDelta({ deltaX: 0, deltaY: 1, deltaMode: 2 }, 500), 500);
  assert.equal(tabWheelDelta({ deltaX: 40, deltaY: 10, deltaMode: 0 }, 500), 0);
  assert.equal(tabWheelDelta({ deltaX: 0, deltaY: 0, deltaMode: 0 }, 500), 0);
  assert.deepEqual(tabScrollOverflow(0, 500, 500), { left: false, right: false });
  assert.deepEqual(tabScrollOverflow(0, 500, 720), { left: false, right: true });
  assert.deepEqual(tabScrollOverflow(120, 500, 720), { left: true, right: true });
  assert.deepEqual(tabScrollOverflow(220, 500, 720), { left: true, right: false });
});

test("the opening screen shows saved recent repositories and allows removing unavailable entries", async () => {
  const { default: App } = await server.ssrLoadModule("/src/app/App.tsx");
  const storage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  try {
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        getItem(key) {
          return key === "forktail.repositorySession"
            ? '{"paths":[],"activePath":null}'
            : key === "forktail.recentRepositories"
              ? '[{"name":"project","path":"/work/project"}]'
              : null;
        },
      },
    });
    const html = renderToStaticMarkup(createElement(App));
    assert.match(html, /Recent repositories/);
    assert.match(html, /class="recent-repository"/);
    assert.match(html, /\/work\/project/);
    assert.match(html, /Remove project from recent repositories/);
    assert.doesNotMatch(html, /class="empty-state"/);
  } finally {
    if (storage) Object.defineProperty(globalThis, "localStorage", storage);
    else delete globalThis.localStorage;
  }
});

test("the start page shortens repository folders and recognizes pasted paths and clone URLs on every platform", async () => {
  const { parentFolder, looksLikePath, looksLikeCloneUrl } = await server.ssrLoadModule(
    "/src/pages/repositories/components/StartPage.tsx",
  );
  assert.equal(parentFolder("/Users/ada/Documents/work/project"), "~/Documents/work");
  assert.equal(parentFolder("/home/ada/project/"), "~");
  assert.equal(parentFolder("C:\\Users\\Ada\\src\\project"), "~\\src");
  assert.equal(parentFolder("/srv/git/project"), "/srv/git");
  assert.equal(parentFolder("/project"), "/");
  for (const path of ["/Users/ada/project", "C:\\work\\project", "d:/work/project", "\\\\server\\share\\project"])
    assert(looksLikePath(path), path);
  for (const text of ["project", "~/project", "https://example.test/team/project.git"])
    assert(!looksLikePath(text), text);
  for (const url of [
    "https://example.test/team/project.git",
    "ssh://git@example.test/team/project.git",
    "git@example.test:team/project.git",
  ])
    assert(looksLikeCloneUrl(url), url);
  for (const text of ["project", "/Users/ada/project", "C:\\work\\project"]) assert(!looksLikeCloneUrl(text), text);
});

test("current branch has an explicit badge and head marker while hidden branch badges disappear", async () => {
  const { CommitGraph } = await server.ssrLoadModule("/src/pages/history/components/CommitGraph.tsx");
  const history = {
    commits: [{ id: "head", parents: [], subject: "Shared commit", author: "Test", timestamp: 1780000000 }],
    refs: [
      { name: "feature", kind: "local", target: "head", current: false },
      { name: "main", kind: "local", target: "head", current: true },
      { name: "origin/feature", kind: "remote", target: "head", current: false },
    ],
    wip: null,
    hasMore: false,
  };
  const html = renderToStaticMarkup(
    createElement(CommitGraph, { history, selected: null, onSelect() {}, hiddenBranches: ["local:feature"] }),
  );
  assert.match(html, /ref-current-label[^>]*>current/);
  assert.match(html, /graph-head-ring/);
  assert.doesNotMatch(html, /current-head-row/);
  assert.doesNotMatch(html, /Branch: feature/);
  assert.match(html, /origin\/feature/);
  assert.match(html, /Shared commit/);
  assert(html.indexOf("Branch: main") < html.indexOf("Remote: origin/feature"));
});

test("working directory does not paint a permanent graph selection, while selected commits still do", async () => {
  const { CommitGraph } = await server.ssrLoadModule("/src/pages/history/components/CommitGraph.tsx");
  const history = {
    commits: [{ id: "head", parents: [], subject: "Saved work", author: "Test", timestamp: 1780000000 }],
    refs: [{ name: "main", kind: "local", target: "head", current: true }],
    wip: { parent: "head", staged: 1, unstaged: 0, untracked: 0, conflicts: 0, files: 1 },
    hasMore: false,
  };
  const render = (selected, worktreeSelected = false) =>
    renderToStaticMarkup(
      createElement(CommitGraph, { history, selected, worktreeSelected, onSelect() {}, onWorktree() {} }),
    );
  assert.match(render(null), /wip-select"[^>]*aria-pressed="false"/);
  assert.match(render(null, true), /wip-select"[^>]*aria-pressed="true"/);
  assert.match(render(null, true), /class="selected-commit wip-row"/);
  // The row highlight is a span, not a <rect> inside the graph SVG.
  assert.match(render(null, true), /class="graph-row-highlight" style="top:0;height:36px"/);
  assert.match(render("head", true), /wip-select"[^>]*aria-pressed="false"/);
  assert.doesNotMatch(render(null), /class="graph-row-highlight"/);
  assert.match(render("head"), /class="graph-row-highlight" style="top:36px;height:36px"/);
  assert.match(render(null), /graph-head-ring/);
});

test("working directory keeps no edge to a branch hidden from history", async () => {
  const { CommitGraph } = await server.ssrLoadModule("/src/pages/history/components/CommitGraph.tsx");
  const history = {
    commits: [],
    refs: [{ name: "main", kind: "local", target: "hidden", current: true }],
    wip: { parent: "hidden", staged: 1, unstaged: 0, untracked: 0, conflicts: 0, files: 1 },
    hasMore: false,
  };
  const html = renderToStaticMarkup(
    createElement(CommitGraph, { history, selected: null, onSelect() {}, hiddenBranches: ["local:main"] }),
  );
  assert.match(html, /wip-select/);
  assert.doesNotMatch(html, /strokeDasharray="4 4"|stroke-dasharray="4 4"|graph-head-ring/);
  const empty = renderToStaticMarkup(
    createElement(CommitGraph, {
      history: { ...history, wip: null },
      selected: null,
      onSelect() {},
      hiddenBranches: ["local:main"],
    }),
  );
  assert.match(empty, /No commits visible with the current filters/);
});

test("local and remote branch sections expose independent global visibility controls", async () => {
  const { default: RepositoryWorkspace } = await server.ssrLoadModule("/src/app/RepositoryWorkspace.tsx");
  const html = renderToStaticMarkup(
    createElement(RepositoryWorkspace, {
      repositoryPath: "/example",
      repositoryName: "example",
      initialBranch: "main",
      gitDir: "/example/.git",
      bare: false,
      refreshRevision: 0,
      onRefresh() {},
      onOpen() {},
    }),
  );
  assert.match(html, /aria-label="Hide all local branches"[^>]*aria-pressed="true"/);
  assert.match(html, /aria-label="Hide all remote branches"[^>]*aria-pressed="true"/);
});

test("file actions copy complete paths and reveal the selected files without shell interpolation", async () => {
  const { runFileAction } = await server.ssrLoadModule("/src/pages/changes/utils/file-actions.ts");
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const previousNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  const calls = [],
    copied = [];
  const paths = ["src/new è guide.txt", "docs/$draft`notes`.md"];
  try {
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: {
        __TAURI_INTERNALS__: {
          invoke: async (command, args) => {
            calls.push([command, args]);
            if (command === "plugin:path|join") return args.paths.join("/");
            if (command === "plugin:opener|reveal_item_in_dir") {
              if (args.paths.some((path) => path.endsWith("deleted.txt"))) throw new Error("File not found");
              return;
            }
            if (command === "open_with_default_app" || command === "open_in_external_editor") return;
            throw new Error(command);
          },
        },
      },
    });
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: { clipboard: { writeText: async (value) => copied.push(value) } },
    });
    await runFileAction("/repo with spaces", paths, "default");
    assert.deepEqual(calls.at(-1), ["open_with_default_app", { repository: "/repo with spaces", paths }]);
    await runFileAction("/repo with spaces", paths, "editor");
    assert.deepEqual(calls.at(-1), [
      "open_in_external_editor",
      { repository: "/repo with spaces", paths, editor: "code" },
    ]);
    calls.length = 0;
    await runFileAction("/repo with spaces", paths, "copy");
    assert.deepEqual(copied, ["/repo with spaces/src/new è guide.txt\n/repo with spaces/docs/$draft`notes`.md"]);
    assert(!calls.some(([command]) => command.startsWith("plugin:opener")));
    await runFileAction("/repo with spaces", paths, "reveal");
    assert.deepEqual(calls.at(-1), [
      "plugin:opener|reveal_item_in_dir",
      { paths: paths.map((path) => "/repo with spaces/" + path) },
    ]);
    await assert.rejects(runFileAction("/repo", ["deleted.txt"], "reveal"), /File not found/);
    navigator.clipboard.writeText = async () => {
      throw new Error("Clipboard unavailable");
    };
    await assert.rejects(runFileAction("/repo", ["file.txt"], "copy"), /Clipboard unavailable/);
  } finally {
    if (previousWindow) Object.defineProperty(globalThis, "window", previousWindow);
    else delete globalThis.window;
    if (previousNavigator) Object.defineProperty(globalThis, "navigator", previousNavigator);
    else delete globalThis.navigator;
  }
});

test("author photos replace commit nodes while preserving HEAD, stash and working directory markers", async () => {
  const { CommitGraph } = await server.ssrLoadModule("/src/pages/history/components/CommitGraph.tsx");
  const history = {
    commits: [
      {
        id: "merge",
        parents: ["base", "side"],
        subject: "Merge",
        author: "Ada Lovelace",
        authorEmail: "Ada@example.com",
        timestamp: 1780000000,
      },
      {
        id: "base",
        parents: [],
        subject: "Base",
        author: "Grace Hopper",
        authorEmail: "grace@example.com",
        timestamp: 1780000000,
      },
      { id: "stash", parents: ["base"], subject: "Stash", author: "Stash Author", timestamp: 1780000000 },
    ],
    refs: [
      { kind: "local", name: "main", target: "merge", current: true },
      { kind: "stash", name: "stash@{0}", target: "stash", current: false },
    ],
    wip: { parent: "merge", staged: 1, unstaged: 0, untracked: 0, conflicts: 0, files: 1 },
    hasMore: false,
  };
  const props = {
    history,
    selected: "merge",
    onSelect() {},
    avatars: true,
    authorAvatars: {
      "ada@example.com": "https://avatars.githubusercontent.com/u/123?s=48",
      "grace@example.com": "https://avatars.githubusercontent.com/u/456?s=48",
    },
  };
  const html = renderToStaticMarkup(createElement(CommitGraph, props));
  assert.equal((html.match(/class="graph-avatar-node"/g) ?? []).length, 1);
  assert.doesNotMatch(html, /<image href="https:\/\/avatars.githubusercontent.com\/u\/123\?s=48"/);
  assert.match(html, /class="graph-merge-node"/);
  assert.match(html, /#git-merge"/);
  assert.match(html, /clip-path="url\(#avatar-/);
  assert.match(html, /<image href="https:\/\/avatars.githubusercontent.com\/u\/456\?s=48"/);
  assert.match(html, /class="graph-head-ring"/);
  assert.match(html, /class="graph-stash-node"/);
  assert.match(html, /r="6"[^>]*stroke-dasharray="3 2"/);
  const classic = renderToStaticMarkup(createElement(CommitGraph, { ...props, avatars: false }));
  assert.doesNotMatch(classic, /graph-avatar-node|<image/);
  assert.match(classic, /class="graph-merge-node"/);
});

test("commit description starts collapsed and restores the repository disclosure preference", async () => {
  const { default: CommitForm } = await server.ssrLoadModule("/src/pages/changes/components/CommitForm.tsx");
  const { RepositoryLayoutProvider } = await server.ssrLoadModule("/src/core/preferences/LayoutPreferences.tsx");
  const props = {
    repositoryPath: "/compact-commit",
    branch: "main",
    head: null,
    staged: 1,
    conflicts: 0,
    pending: false,
    loading: false,
    onCommit: async () => {},
  };
  const compact = renderToStaticMarkup(createElement(CommitForm, props));
  assert.doesNotMatch(compact.match(/<details class="commit-description"[^>]*>/)?.[0] ?? "", / open=/);
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  try {
    for (const open of [false, true]) {
      Object.defineProperty(globalThis, "localStorage", {
        configurable: true,
        value: {
          getItem(key) {
            return key === "forktail.layout:/compact-commit"
              ? JSON.stringify({ sections: { "commit:description": open } })
              : null;
          },
        },
      });
      const html = renderToStaticMarkup(
        createElement(
          RepositoryLayoutProvider,
          { repositoryPath: props.repositoryPath },
          createElement(CommitForm, props),
        ),
      );
      const disclosure = html.match(/<details class="commit-description"[^>]*>/)?.[0];
      assert(disclosure);
      assert.equal(disclosure.includes(' open=""'), open);
      assert.match(html, /<summary>.*Commit description/);
      assert.match(html, /<textarea[^>]*id="[^"]+-commit-description"/);
      assert.match(html, /class="create-commit"[^>]*disabled=""/);
    }
  } finally {
    if (original) Object.defineProperty(globalThis, "localStorage", original);
    else delete globalThis.localStorage;
  }
});

test("terminal action is available from repository navigation without a WIP placeholder", async () => {
  const { default: RepositoryWorkspace } = await server.ssrLoadModule("/src/app/RepositoryWorkspace.tsx");
  const html = renderToStaticMarkup(
    createElement(RepositoryWorkspace, {
      repositoryPath: "/example/project",
      repositoryName: "project",
      initialBranch: "main",
      gitDir: "/example/project/.git",
      bare: false,
      refreshRevision: 0,
      onRefresh() {},
      onOpen() {},
    }),
  );
  assert.match(html, /aria-label="Show terminal"/);
  assert.doesNotMatch(html, /class="wip-control[^>]*aria-label="(?:Open terminal|Show terminal)"/);
});

test("terminal sessions are tabs with their own close button and the Activity Log is a separate panel", async () => {
  const { default: TerminalTabs } = await server.ssrLoadModule("/src/pages/terminal/components/TerminalTabs.tsx");
  const { default: ActivityLog } = await server.ssrLoadModule("/src/pages/terminal/components/ActivityLog.tsx");
  const { I18nProvider } = await server.ssrLoadModule("/src/core/i18n/i18n.tsx");
  const render = (language, component, props) =>
    renderToStaticMarkup(createElement(I18nProvider, { initialLanguage: language }, createElement(component, props)));
  const sessions = [
    { key: 1, state: "running" },
    { key: 2, state: "exited" },
  ];
  for (const language of ["vi", "en"]) {
    const tabs = render(language, TerminalTabs, {
      sessions,
      selected: 1,
      closing: false,
      onSelect() {},
      onClose() {},
      onAdd() {},
      onRename() {},
    });
    assert.match(tabs, /role="tablist"/);
    assert.equal((tabs.match(/role="tab"/g) ?? []).length, 2);
    assert.equal((tabs.match(/class="icon-button close-terminal-tab"/g) ?? []).length, 2);
    assert.match(tabs, language === "vi" ? /aria-label="Đóng terminal 1"/ : /aria-label="Close terminal 1"/);
    assert.match(tabs, /data-active="true" data-state="running"/);
    assert.match(tabs, language === "vi" ? /<small>Đã thoát<\/small>/ : /<small>Exited<\/small>/);
    assert.match(tabs, /class="icon-button terminal-tab-add"/);
    const starting = render(language, TerminalTabs, {
      sessions: [{ key: 1, state: "starting" }],
      selected: 1,
      closing: false,
      onSelect() {},
      onClose() {},
      onAdd() {},
      onRename() {},
    });
    assert.match(starting, /class="icon-button close-terminal-tab"[^>]*disabled=""/);
    const renamed = render(language, TerminalTabs, {
      sessions: [
        { key: 1, state: "running", name: "Server" },
        { key: 2, state: "running" },
      ],
      selected: 1,
      closing: false,
      onSelect() {},
      onClose() {},
      onAdd() {},
      onRename() {},
    });
    assert.match(renamed, /<span>Server<\/span>/);
    assert.match(renamed, /<span>Terminal 2<\/span>/);
    assert.match(renamed, language === "vi" ? /title="Nhấp chuột phải để mở menu/ : /title="Right-click for the menu/);
    const menu = render(language, TerminalTabs, {
      sessions,
      selected: 1,
      closing: false,
      onSelect() {},
      onClose() {},
      onCloseOthers() {},
      onAdd() {},
      onRename() {},
    });
    assert.match(menu, /class="terminal-tabs"/);
    assert.match(menu, /aria-label="(?:Các phiên terminal|Terminal sessions)"/);
    const log = render(language, ActivityLog, { path: "/example", visible: true, refreshRevision: 0 });
    assert.match(log, /class="activity-toolbar"/);
    assert.match(log, /aria-label="(?:Lọc theo trạng thái|Filter by status)"/);
    assert.match(log, language === "vi" ? /không phải terminal/ : /It is not a terminal/);
  }
});

test("new unavailable tool commands stay visible with a reason and confirmation uses native dialog semantics", async () => {
  const { default: CommandPalette } = await server.ssrLoadModule(
    "/src/core/components/command-palette/CommandPalette.tsx",
  );
  const palette = renderToStaticMarkup(
    createElement(CommandPalette, {
      commands: [
        {
          id: "terminal:close",
          label: "Terminate terminal",
          disabled: true,
          disabledReason: "No terminals open.",
          run() {},
        },
      ],
      context: { repository: "project", branch: "main", color: "var(--lane-0)" },
    }),
  );
  assert.match(palette, /aria-disabled="true" title="No terminals open\."/);
  const { default: ConfirmDialog } = await server.ssrLoadModule("/src/core/components/feedback/ConfirmDialog.tsx");
  const html = renderToStaticMarkup(
    createElement(ConfirmDialog, {
      title: "Terminate",
      description: "Output lost.",
      confirm: "Terminate",
      busy: false,
      onConfirm() {},
      onClose() {},
    }),
  );
  assert.match(html, /<dialog[^>]*aria-labelledby=/);
  assert.match(html, /aria-describedby=/);
  assert.match(html, /class="terminal-danger"/);
});

test("native window close can complete after cancellation and requires the destroy capability", async () => {
  const before = globalThis.window;
  globalThis.window = { crypto: globalThis.crypto };
  const { mockIPC, mockWindows, clearMocks } = await server.ssrLoadModule("@tauri-apps/api/mocks");
  const { getCurrentWindow } = await server.ssrLoadModule("@tauri-apps/api/window");
  const { emit } = await server.ssrLoadModule("@tauri-apps/api/event");
  let destroyed = 0,
    cancel = true;
  try {
    mockWindows("main");
    mockIPC(
      (command) => {
        if (command === "plugin:window|destroy") destroyed++;
      },
      { shouldMockEvents: true },
    );
    const stop = await getCurrentWindow().onCloseRequested((event) => {
      if (cancel) event.preventDefault();
    });
    await emit("tauri://close-requested");
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(destroyed, 0);
    cancel = false;
    await emit("tauri://close-requested");
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(destroyed, 1);
    stop();
    const capabilities = JSON.parse(
      readFileSync(new URL("../../src-tauri/capabilities/default.json", import.meta.url), "utf8"),
    );
    assert.ok(capabilities.permissions.includes("core:window:allow-destroy"));
  } finally {
    clearMocks();
    if (before === undefined) delete globalThis.window;
    else globalThis.window = before;
  }
});

test("file history entries and blame expose revision context and escaped commit links in both languages", async () => {
  const { BlameContent, default: FileHistoryPanel } = await server.ssrLoadModule(
    "/src/pages/changes/components/FileHistoryPanel.tsx",
  );
  const { I18nProvider } = await server.ssrLoadModule("/src/core/i18n/i18n.tsx");
  const id = "a".repeat(40);
  for (const language of ["vi", "en"]) {
    const html = renderToStaticMarkup(
      createElement(
        I18nProvider,
        { initialLanguage: language },
        createElement(BlameContent, {
          blame: {
            lines: [
              {
                commitId: id,
                author: "Other <Author>",
                timestamp: 1780000000,
                subject: "Change <script>",
                line: 42,
                content: "<script>alert(1)</script>",
              },
            ],
            message: null,
          },
          onCommit() {},
        }),
      ),
    );
    assert.match(html, /<button[^>]*aria-label="(?:Mở|Open) commit aaaaaaa:/);
    assert.match(html, /<code>aaaaaaa<\/code>/);
    assert.match(html, /Other &lt;Author&gt;/);
    assert.match(html, /file-line-number">42/);
    assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
    assert.doesNotMatch(html, /<script>/);
    assert.match(html, new RegExp(id));
    const empty = renderToStaticMarkup(
      createElement(
        I18nProvider,
        { initialLanguage: language },
        createElement(BlameContent, { blame: { lines: [], message: "The file is empty at this revision." } }),
      ),
    );
    assert.match(empty, /role="status"/);
    assert.match(empty, language === "vi" ? /File rỗng/ : /The file is empty/);
  }
  const history = renderToStaticMarkup(
    createElement(FileHistoryPanel, {
      repositoryPath: "/tmp/example",
      filePath: "è [file].txt",
      commitId: id,
      onClose() {},
      renderRevision() {},
    }),
  );
  assert.match(history, /aria-busy="true"/);
  // History and Blame are tabs of the file panel, like Diff: the tabs and the file header stay, only the body changes.
  const { default: DiffPanel } = await server.ssrLoadModule("/src/pages/changes/components/DiffPanel.tsx");
  const props = {
    repositoryPath: "/tmp/example",
    selection: { group: "unstaged", path: "è [file].txt" },
    refreshRevision: 0,
    mode: "split",
    onModeChange() {},
    onClose() {},
    onToggleMaximize() {},
    maximized: false,
    operation: { current: false },
    externalBusy: false,
    onBusyChange() {},
    onRefresh() {},
    onIgnoreWhitespaceChange() {},
    head: id,
  };
  for (const view of ["history", "blame"]) {
    const panel = renderToStaticMarkup(createElement(DiffPanel, { ...props, initialView: view }));
    assert.match(panel, /^<section[^>]*class="diff-panel"/);
    assert.match(panel, /class="file-view-tabs"/);
    assert.match(panel, /<h2[^>]*>è \[file\].txt<\/h2>/);
    assert.match(panel, new RegExp(`aria-pressed="true"[^>]*>${view === "history" ? "History" : "Blame"}<`));
    assert.equal(panel.includes('class="file-history-panel"'), view === "history");
  }
  // A revision inside History drops its own file header and maximize/close: the outer panel already has them.
  const revision = renderToStaticMarkup(
    createElement(DiffPanel, { ...props, commitId: id, historyEnabled: false, embedded: true, onSelectCommit() {} }),
  );
  assert.doesNotMatch(revision, /class="diff-header"/);
  assert.doesNotMatch(revision, /class="diff-maximize/);
  assert.match(revision, /aria-label="Show commit in graph"/);
});

test("whitespace toggle exposes its state and localized read-only explanation in local and historical diffs", async () => {
  const { default: DiffPanel } = await server.ssrLoadModule("/src/pages/changes/components/DiffPanel.tsx");
  const { I18nProvider } = await server.ssrLoadModule("/src/core/i18n/i18n.tsx");
  const props = {
    repositoryPath: "/example",
    selection: { group: "unstaged", path: "space è 名.txt" },
    refreshRevision: 0,
    mode: "split",
    onModeChange() {},
    onClose() {},
    onToggleMaximize() {},
    maximized: false,
    operation: { current: false },
    externalBusy: false,
    onBusyChange() {},
    onRefresh() {},
    onIgnoreWhitespaceChange() {},
  };
  for (const language of ["vi", "en"]) {
    const [label, short] =
      language === "vi" ? ["Bỏ qua khoảng trắng", "Bỏ qua dấu cách"] : ["Ignore whitespace", "Ignore spaces"];
    const render = (ignoreWhitespace, commitId, extra = {}) =>
      renderToStaticMarkup(
        createElement(
          I18nProvider,
          { initialLanguage: language },
          createElement(DiffPanel, { ...props, ignoreWhitespace, commitId, ...extra }),
        ),
      );
    assert.match(
      render(false),
      new RegExp(
        `<button class="diff-whitespace" aria-pressed="false" aria-label="${label}"[^>]*>.*?<span class="control-label">${short}</span></button>`,
      ),
    );
    const enabled = render(true);
    assert.match(enabled, new RegExp(`<button class="diff-whitespace" aria-pressed="true" aria-label="${label}"`));
    assert.match(enabled, language === "vi" ? /Tắt bộ lọc để stage/ : /Turn off the filter to stage/);
    assert.doesNotMatch(render(true, "a".repeat(40)), /Tắt bộ lọc để stage|Turn off the filter to stage/);
    assert.match(render(false, undefined, { externalBusy: true }), /class="diff-whitespace"[^>]*disabled=""/);
    assert.match(render(false, undefined, { selection: null }), /class="diff-whitespace"[^>]*disabled=""/);
  }
});
test("word wrap toggle in the diff toolbar reflects the editor preference and wraps the diff table", async () => {
  const { default: DiffPanel } = await server.ssrLoadModule("/src/pages/changes/components/DiffPanel.tsx");
  const { I18nProvider } = await server.ssrLoadModule("/src/core/i18n/i18n.tsx");
  const editorPreferences = {
    syntaxHighlighting: true,
    lineNumbers: true,
    fontFamily: "JetBrains Mono",
    fontSize: 12,
    tabWidth: 4,
    wordWrap: false,
  };
  const props = {
    repositoryPath: "/example",
    selection: { group: "unstaged", path: "a.txt" },
    refreshRevision: 0,
    mode: "inline",
    onModeChange() {},
    onClose() {},
    onToggleMaximize() {},
    maximized: false,
    operation: { current: false },
    externalBusy: false,
    onBusyChange() {},
    onRefresh() {},
    onIgnoreWhitespaceChange() {},
    onWordWrapChange() {},
  };
  for (const [language, label, short] of [
    ["vi", "Tự xuống dòng", "Xuống dòng"],
    ["en", "Word wrap", "Wrap"],
  ]) {
    const render = (wordWrap, extra = {}) =>
      renderToStaticMarkup(
        createElement(
          I18nProvider,
          { initialLanguage: language },
          createElement(DiffPanel, { ...props, editorPreferences: { ...editorPreferences, wordWrap }, ...extra }),
        ),
      );
    // Visible toggles, not a menu: the label is on screen and the shortcut in the tooltip.
    assert.match(
      render(false),
      new RegExp(
        `<button class="diff-wrap" aria-pressed="false" aria-label="${label}" title="[^"]*Alt\\+Z\\)"><svg[^>]*>.*?</svg><span class="control-label">${short}</span></button>`,
      ),
    );
    assert.match(render(true), /<button class="diff-wrap" aria-pressed="true"/);
    assert.doesNotMatch(render(false), /<details/);
    assert.match(render(false, { selection: null }), /class="diff-wrap"[^>]*disabled=""/);
  }
  const css = readFileSync(new URL("../core/components/diff/DiffTable.css", import.meta.url), "utf8");
  assert.match(css, /\.diff-table\.wrap \.diff-code[^{]*\{\s*white-space: pre-wrap;\s*\}/);
  assert.match(css, /\.diff-code \{\s*white-space: pre;/);
});
test("graph branch labels expose checkout without making Git tags or HEAD aliases actionable", async () => {
  const { CommitGraph } = await server.ssrLoadModule("/src/pages/history/components/CommitGraph.tsx");
  const history = {
    commits: [
      { id: "a".repeat(40), parents: [], subject: "Main", author: "Test", timestamp: 1780000000 },
      { id: "b".repeat(40), parents: ["a".repeat(40)], subject: "Feature", author: "Test", timestamp: 1780000001 },
    ],
    refs: [
      { kind: "local", name: "main", target: "a".repeat(40), current: false },
      { kind: "local", name: "feature", target: "b".repeat(40), current: true },
      { kind: "tag", name: "v1", target: "a".repeat(40), current: false },
      { kind: "remote", name: "origin/HEAD", target: "a".repeat(40), current: false },
    ],
    wip: null,
    hasMore: false,
  };
  const render = (branchDisabled) =>
    renderToStaticMarkup(
      createElement(CommitGraph, {
        history,
        selected: null,
        onSelect() {},
        onCheckoutRef() {},
        onMerge() {},
        branchDisabled,
      }),
    );
  const badges = render(false).match(/<span\b[^>]*class="ref-badge[^>]*>/g);
  const main = badges.find((badge) => badge.includes('title="Local branch: main'));
  assert.match(main, /role="button"/);
  assert.match(main, /tabindex="0"/);
  assert.match(main, /aria-disabled="false"/);
  assert.match(main, /ref-draggable/);
  assert.match(
    badges.find((badge) => badge.includes('title="Local branch: feature')),
    /aria-disabled="true"/,
  );
  for (const badge of badges.filter((badge) => badge.includes("ref-tag") || badge.includes("origin/HEAD")))
    assert.doesNotMatch(badge, /role="button"/);
  const busy = render(true)
    .match(/<span\b[^>]*class="ref-badge[^>]*>/g)
    .find((badge) => badge.includes('title="Local branch: main'));
  assert.match(busy, /aria-disabled="true"/);
  assert.doesNotMatch(busy, /tabindex="0"/);
});

test("disabled legacy commands remain visible and explained in both languages", async () => {
  const { default: CommandPalette } = await server.ssrLoadModule(
    "/src/core/components/command-palette/CommandPalette.tsx",
  );
  const { I18nProvider } = await server.ssrLoadModule("/src/core/i18n/i18n.tsx");
  for (const language of ["vi", "en"]) {
    const html = renderToStaticMarkup(
      createElement(
        I18nProvider,
        { initialLanguage: language },
        createElement(CommandPalette, {
          active: true,
          commands: [{ id: "locked", label: "Unavailable action", disabled: true, run() {} }],
        }),
      ),
    );
    assert.match(html, /role="option" aria-disabled="true"/);
    assert.match(html, /Unavailable action/);
    assert.match(
      html,
      language === "vi"
        ? /title="Lệnh không dùng được ở trạng thái hiện tại của repository\."/
        : /title="Command unavailable in the current repository state\."/,
    );
  }
});

test("merge picker keeps local and remote references distinct, searchable and escaped", async () => {
  const { MergeDialog } = await server.ssrLoadModule("/src/pages/history/components/CommitOperationDialogs.tsx");
  const html = renderToStaticMarkup(
    createElement(MergeDialog, {
      request: {
        kind: "merge",
        branch: "main",
        head: "a".repeat(40),
        commits: [],
        sources: [
          { ref: "refs/heads/feature", name: "feature<&>", remote: false },
          { ref: "refs/remotes/origin/feature", name: "origin/feature", remote: true },
        ],
      },
      busy: false,
      error: "",
      onClose() {},
      onSubmit() {},
    }),
  );
  assert.doesNotMatch(html, /<select/);
  assert.match(html, /role="combobox" aria-label="Branch to merge"/);
  assert.match(html, /role="listbox"/);
  assert.match(html, /role="group" aria-label="Local"/);
  assert.match(html, /role="group" aria-label="Remote"/);
  assert.match(html, /feature&lt;&amp;&gt;/);
  assert.equal((html.match(/role="option" aria-selected="true"/g) ?? []).length, 1);
});

test("dialog backdrops preserve inside drags and respect cancellation guards", async () => {
  const beforeDocument = globalThis.document,
    beforeDialog = globalThis.HTMLDialogElement;
  const handlers = {};
  class Dialog {
    open = true;
    blocked = false;
    getBoundingClientRect() {
      return { left: 10, right: 100, top: 10, bottom: 100 };
    }
    dispatchEvent(event) {
      assert.equal(event.type, "cancel");
      return !this.blocked;
    }
    close() {
      this.open = false;
    }
  }
  try {
    globalThis.document = {
      addEventListener(name, handler) {
        handlers[name] = handler;
      },
    };
    globalThis.HTMLDialogElement = Dialog;
    await server.ssrLoadModule("/src/core/components/dialog/dialog-backdrop.ts");
    const dialog = new Dialog();
    const inside = { target: dialog, clientX: 50, clientY: 50 };
    const outside = { target: dialog, clientX: 200, clientY: 200 };
    handlers.mousedown(inside);
    handlers.click(outside);
    assert.equal(dialog.open, true, "drag beginning on dialog padding must stay open");
    handlers.mousedown(outside);
    handlers.click(inside);
    assert.equal(dialog.open, true, "drag ending inside must stay open");
    dialog.blocked = true;
    handlers.mousedown(outside);
    handlers.click(outside);
    assert.equal(dialog.open, true, "busy dialog cancellation guard must win");
    dialog.blocked = false;
    handlers.mousedown(outside);
    handlers.click(outside);
    assert.equal(dialog.open, false, "ordinary backdrop click must close");
  } finally {
    if (beforeDocument === undefined) delete globalThis.document;
    else globalThis.document = beforeDocument;
    if (beforeDialog === undefined) delete globalThis.HTMLDialogElement;
    else globalThis.HTMLDialogElement = beforeDialog;
  }
});

test("invalid saved graph aids keep defaults while explicit false stays disabled", async () => {
  const before = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const { CommitGraph } = await server.ssrLoadModule("/src/pages/history/components/CommitGraph.tsx");
  const id = "a".repeat(40);
  const history = {
    commits: [{ id, parents: [], subject: "Test", author: "Test", timestamp: 1780000000 }],
    refs: [
      { kind: "local", name: "main", target: id, current: true },
      { kind: "remote", name: "origin/main", target: id, current: false },
    ],
    wip: null,
    hasMore: false,
  };
  try {
    for (const [saved, fused] of [
      ['{"hover":0,"fuseRemotes":null,"refLinks":"false"}', true],
      ["null", true],
      ["[]", true],
      ['{"fuseRemotes":false}', false],
    ]) {
      Object.defineProperty(globalThis, "localStorage", {
        configurable: true,
        value: {
          getItem(key) {
            return key === "forktail.graphAids" ? saved : null;
          },
        },
      });
      const html = renderToStaticMarkup(createElement(CommitGraph, { history, selected: null, onSelect() {} }));
      assert.equal(html.includes("ref-remote"), !fused, saved);
      assert.match(html, /ref-sync-synced/, saved);
    }
  } finally {
    if (before) Object.defineProperty(globalThis, "localStorage", before);
    else delete globalThis.localStorage;
  }
});

test("a merge blocked by local changes explains why and offers stash and merge", async () => {
  const { MergeBlockedDialog } = await server.ssrLoadModule("/src/pages/history/components/CommitOperationDialogs.tsx");
  const html = renderToStaticMarkup(
    createElement(MergeBlockedDialog, {
      blocked: {
        mode: "no-ff",
        request: { kind: "merge", branch: "main", head: "a".repeat(40), commits: [], onto: "refs/heads/feature<&>" },
      },
      busy: false,
      error: "",
      onClose() {},
      onShowChanges() {},
      onStashAndMerge() {},
    }),
  );
  assert.match(html, /class="git-dialog"/);
  assert.match(html, /class="dialog-note is-warning"/);
  assert.match(html, /<code[^>]*>feature&lt;&amp;&gt;<\/code>/);
  assert.match(html, />Show changes<\/button>/);
  assert.match(html, /class="primary">Stash and merge<\/button>/);
});

test("GitLab settings reuse glab login without requesting or submitting credentials", async () => {
  const { default: GitLabSettings } = await server.ssrLoadModule("/src/pages/pipelines/components/GitLabSettings.tsx");
  const { I18nProvider } = await server.ssrLoadModule("/src/core/i18n/i18n.tsx");
  for (const language of ["vi", "en"]) {
    const html = renderToStaticMarkup(
      createElement(I18nProvider, { initialLanguage: language }, createElement(GitLabSettings)),
    );
    assert.match(html, /glab auth login --hostname/);
    assert.match(html, /--web/);
    assert.doesNotMatch(html, /type="password"/);
    assert.match(html, language === "vi" ? /Xác minh và kết nối glab/ : /Verify and connect glab/);
  }
  const source = readFileSync(new URL("../pages/pipelines/components/GitLabSettings.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(source, /gitlab_connect["']|token:|disconnect:|gitlabConnection\([^)]*token/i);
  const api = readFileSync(new URL("../pages/pipelines/services/api.ts", import.meta.url), "utf8");
  assert.match(api, /gitlabConnection: \(args: \{ instance: string \}\)[^,]*invoke\("gitlab_connection", args\)/);
  assert.doesNotMatch(api, /gitlab_connect["']/);
});

test("job logs render as escaped text with refresh, follow and truncation controls", async () => {
  const { default: JobLog } = await server.ssrLoadModule("/src/pages/pipelines/components/GitLabJobLog.tsx");
  const html = renderToStaticMarkup(
    createElement(JobLog, {
      name: "compile",
      log: { text: "<script>alert(1)</script>", truncated: true },
      error: null,
      busy: false,
      onRefresh() {},
      onClose() {},
    }),
  );
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /last 2 MiB/);
  assert.match(html, /Follow output/);
  assert.match(html, /Refresh log/);
});

test("tag dialogs offer lightweight and annotated tags, tag pushes and scoped deletion in both languages", async () => {
  const { TagDialog, PushTagsDialog, DeleteTagDialog } = await server.ssrLoadModule(
    "/src/pages/branches/components/TagDialogs.tsx",
  );
  const { CommitGraph } = await server.ssrLoadModule("/src/pages/history/components/CommitGraph.tsx");
  const { I18nProvider, catalogs } = await server.ssrLoadModule("/src/core/i18n/i18n.tsx");
  const props = {
    repositoryPath: "/example/project",
    busy: false,
    operation: { current: false },
    onBusyChange() {},
    onClose() {},
    onRefresh() {},
  };
  const commit = "c".repeat(40);
  for (const language of ["vi", "en"]) {
    const render = (component, extra) =>
      renderToStaticMarkup(
        createElement(I18nProvider, { initialLanguage: language }, createElement(component, { ...props, ...extra })),
      );
    const create = render(TagDialog, { request: { action: "create", commit } });
    assert.match(create, /<code>cccccccc<\/code>/);
    assert.equal((create.match(/name="tag-kind"/g) ?? []).length, 2);
    assert.match(create, language === "vi" ? /Lightweight.*Có chú thích/ : /Lightweight.*Annotated/);
    assert.doesNotMatch(create, /<textarea/);
    assert.match(create, /class="primary" disabled/);
    // Editing waits for the tag's current message before enabling the form.
    assert.match(render(TagDialog, { request: { action: "edit", name: "v1.0.0" } }), /<fieldset disabled/);
    const push = render(PushTagsDialog, { name: "v1.0.0", count: 3 });
    assert.match(push, language === "vi" ? /Chỉ v1\.0\.0.*Tất cả tag \(3\)/ : /Only v1\.0\.0.*All tags \(3\)/);
    assert.match(push, /type="checkbox"/);
    assert.doesNotMatch(render(PushTagsDialog, { name: null, count: 3 }), /aria-pressed/);
    const deletion = render(DeleteTagDialog, { name: "v1.0.0", target: commit });
    assert.match(deletion, /name="tag-delete-scope"[^>]*checked/);
    assert.match(deletion, /class="dialog-danger"/);
    assert.match(deletion, language === "vi" ? /Xoá tag v1\.0\.0/ : /Delete tag v1\.0\.0/);
  }
  const source = ["TagControls", "TagDialogs"]
    .map((name) => readFileSync(new URL(`../pages/branches/components/${name}.tsx`, import.meta.url), "utf8"))
    .join("\n");
  for (const [, key] of source.matchAll(/"((?:tag|common|push)\.[\w.]+)"/g))
    for (const language of ["vi", "en"]) assert.ok(catalogs[language][key], `${language}: ${key}`);
  const id = "d".repeat(40);
  const history = {
    commits: [{ id, parents: [], subject: "Release", author: "Test", timestamp: 1780000000 }],
    refs: [{ name: "v1", kind: "tag", target: id, current: false, annotated: true }],
    wip: null,
    hasMore: false,
  };
  const html = renderToStaticMarkup(
    createElement(CommitGraph, { history, selected: null, onSelect() {}, onTagMenu() {} }),
  );
  assert.match(html, /class="ref-badge ref-tag/);
});

test("the graph menu explains one commit or the whole selection", async () => {
  const { CommitGraph } = await server.ssrLoadModule("/src/pages/history/components/CommitGraph.tsx");
  const { I18nProvider } = await server.ssrLoadModule("/src/core/i18n/i18n.tsx");
  const ids = ["a".repeat(40), "b".repeat(40)];
  const history = {
    commits: ids.map((id, index) => ({
      id,
      parents: index ? [ids[0]] : [],
      subject: `Commit ${index + 1}`,
      author: "Test",
      timestamp: 1780000000 + index,
    })),
    refs: [],
    wip: null,
    hasMore: false,
  };
  const render = (extra) =>
    renderToStaticMarkup(
      createElement(
        I18nProvider,
        { initialLanguage: "en" },
        createElement(CommitGraph, { history, selected: null, onSelect() {}, ...extra }),
      ),
    );
  // Without the handler the commit row is not announced as a menu; with it, it is.
  const plain = render({});
  assert.doesNotMatch(plain, /class="commit-subject commit-select" aria-haspopup="menu"/);
  const withExplain = render({ onExplain() {} });
  assert.match(withExplain, /class="commit-subject commit-select" aria-haspopup="menu"/);
  // The multi-select hint appears even when cherry-pick is not offered.
  assert.match(withExplain, /class="commit-selection-hint"/);
  const source = readFileSync(new URL("../pages/history/hooks/use-graph-menus.ts", import.meta.url), "utf8");
  assert.match(
    source,
    /commits\.length > 1\s*\? t\("graph\.menu\.explainCount", \{ count: commits\.length \}\)\s*: t\("graph\.menu\.explainCommit"\)/,
  );
  assert.match(source, /action: \(\) => onExplain\(commits\.map\(\(commit\) => commit\.id\)\)/);
});

test("the explanation dialog shows loading, an error with retry and the rendered reply", async () => {
  const { default: CommitExplanationDialog } = await server.ssrLoadModule(
    "/src/pages/history/components/CommitExplanationDialog.tsx",
  );
  const { I18nProvider } = await server.ssrLoadModule("/src/core/i18n/i18n.tsx");
  const id = "a".repeat(40);
  const html = renderToStaticMarkup(
    createElement(
      I18nProvider,
      { initialLanguage: "en" },
      createElement(CommitExplanationDialog, { repositoryPath: "/example", commitIds: [id], onClose() {} }),
    ),
  );
  assert.match(html, /class="git-dialog commit-explanation-dialog"/);
  assert.match(html, /aria-busy="false"/);
  assert.match(html, /Commit explanation/);
  assert.match(html, /One commit:/);
  assert.match(html, /<code>aaaaaaa<\/code>/);
  assert.match(html, />Regenerate<\/button>/);
  assert.match(html, />Close<\/button>/);
  const many = renderToStaticMarkup(
    createElement(
      I18nProvider,
      { initialLanguage: "en" },
      createElement(CommitExplanationDialog, {
        repositoryPath: "/example",
        commitIds: [id, "b".repeat(40)],
        onClose() {},
      }),
    ),
  );
  assert.match(many, /2 commits:/);
  assert.match(many, /aaaaaaa . bbbbbbb/);
  const source = readFileSync(
    new URL("../pages/history/components/CommitExplanationDialog.tsx", import.meta.url),
    "utf8",
  );
  assert.match(source, /historyApi\s*\.explainCommits\(/);
  assert.match(source, /refresh: attempt > 0/);
  assert.match(source, /historyApi\.cancelExplanation\(/);
  const api = readFileSync(new URL("../pages/history/services/api.ts", import.meta.url), "utf8");
  assert.match(api, /explainCommits: \(args: \{[^}]*\}\)[^,]*invoke\("repository_explain_commits", args\)/);
  assert.match(api, /cancelExplanation: .*invoke\("repository_cancel_commit_explanation", args\)/);
  assert.match(source, /commitExplanationPrompt\.trim\(\) \|\| defaultCommitExplanationPrompt/);
  assert.match(source, /t\("common\.retry"\)/);
  assert.match(source, /t\("commitExplanation\.regenerate"\)/);
  assert.match(source, /error\s*\? \(?\s*<button type="button" onClick=\{\(\) => setAttempt/);
  // While the request runs the dialog says so and offers to stop it.
  assert.match(source, /t\("commitExplanation\.generating"\)/);
  assert.match(
    source,
    /generating && \(?\s*<button\s+type="button"\s+onClick=\{\(\) => \{\s*cancel\(\);\s*close\(\);\s*\}\}/,
  );
  // Closing does not cancel: the reply is already being paid for and goes to the cache.
  assert.match(source, /const close = \(\) => \{\s*\+\+run\.current;\s*onClose\(\);\s*\}/);
  assert.match(source, /t\("commitExplanation\.cached"\)/);
  assert.match(source, /role="alert"/);
});

test("the Markdown reader escapes HTML and keeps headings, lists and emphasis", async () => {
  const { parseMarkdown, parseInline } = await server.ssrLoadModule("/src/core/utils/markdown.ts");
  const blocks = parseMarkdown(
    "# Title\n\nText with **bold** and `code`.\n\n- one\n- two\n\n1. first\n2. second\n\n```\nconst a = 1;\n```",
  );
  assert.deepEqual(
    blocks.map((block) => block.kind),
    ["heading", "paragraph", "list", "list", "code"],
  );
  assert.equal(blocks[0].level, 1);
  assert.equal(blocks[2].ordered, false);
  assert.deepEqual(blocks[2].items, ["one", "two"]);
  assert.equal(blocks[3].ordered, true);
  assert.equal(blocks[4].text, "const a = 1;");
  assert.deepEqual(parseInline("**b** *i* `c`"), [
    { text: "b", bold: true },
    { text: " " },
    { text: "i", italic: true },
    { text: " " },
    { text: "c", code: true },
  ]);
  // A reply is rendered as text, never as HTML: the reader returns plain strings.
  const html = parseMarkdown("<img src=x onerror=alert(1)>");
  assert.equal(html[0].text, "<img src=x onerror=alert(1)>");
  assert.equal(parseMarkdown("").length, 0);
});

test("the explanation prompt is a setting of its own with a reset", async () => {
  const { default: ThemeSettings } = await server.ssrLoadModule("/src/app/ThemeSettings.tsx");
  const { defaultGitPreferences, defaultCommitExplanationPrompt, defaultCommitMessagePrompt } =
    await server.ssrLoadModule("/src/core/preferences/git-preferences.ts");
  assert.notEqual(defaultCommitExplanationPrompt, defaultCommitMessagePrompt);
  assert.equal(defaultGitPreferences.commitExplanationPrompt, defaultCommitExplanationPrompt);
  const props = {
    open: false,
    onClose() {},
    selected: "forktail",
    onChange() {},
    editorPreferences: {
      syntaxHighlighting: true,
      lineNumbers: true,
      fontFamily: "JetBrains Mono",
      fontSize: 12,
      tabWidth: 4,
      wordWrap: false,
    },
    onEditorPreferencesChange() {},
  };
  const storage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  try {
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        getItem(key) {
          return key === "forktail.commitExplanationPrompt" ? "Explain it in one line." : null;
        },
      },
    });
    const html = renderToStaticMarkup(createElement(ThemeSettings, { ...props, initialSection: "git" }));
    assert.match(html, /data-setting="commit-explanation-prompt"/);
    assert.match(html, /aria-label="Instructions for explaining commits"/);
    assert.match(html, /Explain it in one line\./);
    assert.match(html, /aria-label="Reset Instructions for explaining commits to default"/);
  } finally {
    if (storage) Object.defineProperty(globalThis, "localStorage", storage);
    else delete globalThis.localStorage;
  }
});

test("commit explanation errors are translated in both languages and match the Rust strings", async () => {
  const { catalogs } = await server.ssrLoadModule("/src/core/i18n/i18n.tsx");
  for (const key of [
    "noCommits",
    "tooMany",
    "invalidSha",
    "invalidMetadata",
    "invalidDate",
    "readFailed",
    "emptyReply",
    "spawnFailed",
  ]) {
    const id = `commitExplanation.error.${key}`;
    assert.ok(catalogs.vi[id], `missing vi: ${id}`);
    assert.ok(catalogs.en[id], `missing en: ${id}`);
    assert.notEqual(catalogs.vi[id], catalogs.en[id], `untranslated: ${id}`);
  }
  for (const key of ["title", "commitCount", "generating", "copy", "regenerate", "error.failed"]) {
    const id = `commitExplanation.${key}`;
    assert.ok(catalogs.vi[id], `missing vi: ${id}`);
    assert.ok(catalogs.en[id], `missing en: ${id}`);
  }
  const rust = readFileSync(new URL("../../src-tauri/src/commit_explanation.rs", import.meta.url), "utf8");
  for (const key of ["noCommits", "invalidSha", "invalidMetadata", "invalidDate", "readFailed"]) {
    assert.ok(
      rust.includes(`app_error!("commitExplanation.error.${key}"`),
      `Rust does not send commitExplanation.error.${key}`,
    );
  }
  assert.match(rust, /app_error!\("commitExplanation\.error\.tooMany", count = MAX_COMMITS\)/);
  assert.match(catalogs.vi["commitExplanation.error.tooMany"], /\{count\}/);
});

test("commit composer frees the summary input and groups AI tools into a labeled split control", async () => {
  const { default: CommitForm } = await server.ssrLoadModule("/src/pages/changes/components/CommitForm.tsx");
  const { I18nProvider } = await server.ssrLoadModule("/src/core/i18n/i18n.tsx");
  for (const language of ["vi", "en"]) {
    const html = renderToStaticMarkup(
      createElement(
        I18nProvider,
        { initialLanguage: language },
        createElement(CommitForm, {
          repositoryPath: "/example/project",
          head: "a".repeat(40),
          branch: "main",
          staged: 2,
          unstaged: 1,
          conflicts: 0,
          pending: false,
          loading: false,
          async onCommit() {},
          async onCompose() {
            return { created: [] };
          },
        }),
      ),
    );
    assert.match(html, /class="commit-ai-split"/);
    assert.match(html, /class="generate-message"/);
    assert.match(html, /class="commit-ai-more"/);
    assert.match(html, language === "vi" ? />Tạo<\/span>/ : />Generate<\/span>/);
  }
});

test("WIP row displays WIP chip, semantic counters and compact diff-stat", async () => {
  const { CommitGraph } = await server.ssrLoadModule("/src/pages/history/components/CommitGraph.tsx");
  const { I18nProvider } = await server.ssrLoadModule("/src/core/i18n/i18n.tsx");
  const history = {
    commits: [{ id: "a".repeat(40), parents: [], subject: "Initial commit", author: "Test", timestamp: 1780000000 }],
    refs: [],
    wip: {
      parent: "a".repeat(40),
      staged: 2,
      unstaged: 1,
      untracked: 2,
      conflicts: 1,
      files: 5,
      added: 42,
      removed: 18,
    },
    hasMore: false,
  };
  const html = renderToStaticMarkup(
    createElement(
      I18nProvider,
      { initialLanguage: "en" },
      createElement(CommitGraph, { history, selected: null, onSelect() {} }),
    ),
  );
  assert.match(html, /class="wip-ref-chip">WIP<\/span>/);
  assert.match(html, /class="wip-stat wip-stat-conflicts">1 conflicted<\/span>/);
  assert.match(html, /class="wip-stat wip-stat-staged">2 staged<\/span>/);
  assert.match(html, /class="wip-stat wip-stat-unstaged">3 unstaged<\/span>/);
  assert.match(html, /class="wip-diffstat"[^>]*><b>\+42<\/b><i>−18<\/i><\/span>/);
});

test("nextUnresolvedBlock jumps to the next open conflict and wraps cleanly", async () => {
  const { nextUnresolvedBlock } = await server.ssrLoadModule("/src/pages/changes/utils/conflicts.ts");
  const blocks = [1, 3, 5, 7];
  // Block 1 resolved, blocks 2, 3, 4 unresolved
  const choices = { 1: { ours: [0], theirs: [] } };
  assert.equal(nextUnresolvedBlock(blocks, choices, 1, 1), 2);
  assert.equal(nextUnresolvedBlock(blocks, choices, 2, 1), 3);
  assert.equal(nextUnresolvedBlock(blocks, choices, 4, 1), 2);
  assert.equal(nextUnresolvedBlock(blocks, choices, 2, -1), 4);
  // All resolved
  const all = {
    1: { ours: [0], theirs: [] },
    3: { ours: [0], theirs: [] },
    5: { ours: [0], theirs: [] },
    7: { ours: [0], theirs: [] },
  };
  assert.equal(nextUnresolvedBlock(blocks, all, 1, 1), null);
});

test("AI commit menu stays inside the panel and viewport whether the split control wraps or not", async () => {
  const { commitMenuPosition } = await server.ssrLoadModule("/src/pages/changes/components/CommitMenu.tsx");
  const viewport = { width: 1280, height: 800 };
  // Wrapped to the left side of a narrow commit panel: opens aligned to the control's left edge.
  assert.deepEqual(
    commitMenuPosition({ left: 972, right: 1072, top: 700, bottom: 726 }, viewport, { left: 960, right: 1280 }),
    { left: 972, bottom: 106 },
  );
  // Single-row wide commit panel: opens flush with the control's right edge.
  assert.deepEqual(
    commitMenuPosition({ left: 1168, right: 1268, top: 700, bottom: 726 }, viewport, { left: 880, right: 1280 }),
    { left: 1000, bottom: 106 },
  );
  // Panel narrower than the menu: clamps inside the viewport instead of clipping off the right edge.
  assert.deepEqual(
    commitMenuPosition({ left: 1052, right: 1152, top: 700, bottom: 726 }, viewport, { left: 1040, right: 1280 }),
    { left: 1004, bottom: 106 },
  );
  // Near the top of the viewport: flips below the trigger.
  assert.deepEqual(
    commitMenuPosition({ left: 972, right: 1072, top: 80, bottom: 106 }, viewport, { left: 960, right: 1280 }),
    { left: 972, top: 112 },
  );
});
