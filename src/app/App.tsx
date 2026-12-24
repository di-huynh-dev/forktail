import { useI18n } from "@/core/i18n/i18n";
import { useCallback, useEffect, useMemo, useRef, useState, type SetStateAction } from "react";
import gitApi from "@/core/services/git.api";
import repositoriesApi from "@/pages/repositories/services/api";
import { isTauri } from "@/libs/tauri/tauri-core";
import "./App.css";
import "@/core/theme/themes.css";
import ThemeSettings from "./ThemeSettings";
import type { SettingsSection } from "./settings-sections";
import { themePaletteCommand } from "./ThemeChoices";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { listen } from "@tauri-apps/api/event";
import ConfirmDialog from "@/core/components/feedback/ConfirmDialog";
import { gitPreferences } from "@/core/preferences/git-preferences";
import Toasts, { ToastSlot, showToast } from "@/core/components/feedback/Toasts";
import { formatRelativeTime } from "@/core/utils/relative-time";
import { FileViewProvider } from "@/core/preferences/FileViewPreferences";
import RepositoryWorkspace from "./RepositoryWorkspace";
import BrandMark from "@/core/components/layout/BrandMark";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import CommandPalette, { modifierKey, type Command } from "@/core/components/command-palette/CommandPalette";
import { UPDATES_ENABLED } from "@/core/services/app-updater";
import { defaultZoom, stepZoom, zoomLevels } from "@/core/utils/zoom";

import type { TabStatus } from "@/pages/repositories/components/RepositoryTabs";
import { StartPanel } from "@/app/components/StartPanel";
import { AppHeader } from "@/app/components/AppHeader";
import { WorkspacePanel } from "@/app/components/WorkspacePanel";
import { GroupPanel } from "@/pages/repositories/components/RepoGroupViews";
import { GroupDialog } from "@/pages/repositories/components/RepoGroupDialog";
import type { GroupDialogState } from "@/pages/repositories/types/repositories.types";
import EnvironmentBoard from "@/pages/environments/components/EnvironmentBoard";
import MergeRequestComposer from "@/pages/merge-requests/components/MergeRequestComposer";
import PushedRequests from "@/pages/merge-requests/components/PushedRequests";
import MergeRequestPage from "@/pages/merge-requests/components/MergeRequestPage";
import { useMergeRequestInbox } from "@/pages/merge-requests/hooks/use-merge-request-inbox";
import type { ComposeStart } from "@/pages/merge-requests/types/compose.types";
import type { SelectedRequest } from "@/pages/merge-requests/types/merge-requests.types";
import { inboxEntries, waitingFor } from "@/pages/merge-requests/utils/inbox";
import { loadProjectProfiles } from "@/core/environments/project-profiles";
import type { HostTarget } from "@/core/hosting/hosting";
import { HostScope, wordingKey, type HostWording } from "@/core/hosting/wording";
import LinkProblem from "@/core/components/feedback/LinkProblem";
import { openLink } from "@/core/links/open-link";
import { nameOf } from "@/pages/repositories/utils/repo-names";
import {
  activeGroup,
  followActivePath,
  readRepoGroups,
  removeRepoPath,
  replaceRepoPath,
  restoreRepoPath,
  visibleTabs,
  type RepoGroups,
} from "@/pages/repositories/utils/repo-groups";
import { readGitAccounts, type GitAccount, type RepositoryGitAccount } from "@/pages/settings/utils/git-accounts";
import {
  activateRepositoryTab,
  addRepositoryTab,
  closeRepositoryTab,
  loadRepositoryPreferences,
  moveRepositoryTab,
  replaceRepositoryTab,
  rememberRepository,
  restoreRepositoryTabs,
  type Repository,
  type RepositoryTabsState,
} from "@/pages/repositories/utils/repository-session";
import type { PushedRefs } from "@/core/gitlab/gitlab";
import { setPreferredPipelineSettingsProvider } from "@/pages/pipelines/components/PipelineSettings";
import { configurePipelineNotifier } from "@/pages/pipelines/services/pipeline-alert-delivery";
import { watchPushedPipelines } from "@/pages/pipelines/services/pushed-pipelines";
import type { PipelineJumpTarget } from "@/pages/pipelines/types/pipelines.types";
import { useDiagnosticsCommands } from "@/app/hooks/use-diagnostics-commands";
import { useRequestComposer } from "@/app/hooks/use-request-composer";
import { useUpdateActions } from "@/app/hooks/use-update-actions";
import { useAppShortcuts } from "@/app/hooks/use-app-shortcuts";
import { useGroupActions } from "@/app/hooks/use-group-actions";
import { useCloneJob } from "@/app/hooks/use-clone-job";
import { useAppPreferences } from "@/app/hooks/use-app-preferences";
import { useWorkspaceEditors } from "@/app/hooks/use-workspace-editors";
import { afterRestore, leftReviews, openingHome, toggledHome, type Home } from "@/app/utils/home";
import type { RepositoryJump, RepositoryView } from "@/core/types/git.types";
import { moveSavedProject } from "@/app/utils/move-project";
import { workspaceCommands, type WorkspaceAction, type WorkspaceRequest } from "@/app/utils/workspace-commands";
import { workspaceSections } from "@/app/utils/workspace-sections";
import { openInExternalEditor, openInExternalTerminal } from "@/core/services/external-tools";

function App() {
  const { t, message, language, locale } = useI18n();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsSection, setSettingsSection] = useState<SettingsSection>("general");
  const openSettings = useCallback((section: SettingsSection = "general") => {
    setSettingsSection(section);
    setSettingsOpen(true);
  }, []);
  const connectHost = (wording: HostWording) => {
    if (wording !== "both") setPreferredPipelineSettingsProvider(wording);
    openSettings("gitlab");
  };
  const [gitAccounts, setGitAccounts] = useState<GitAccount[]>(() => {
    try {
      return readGitAccounts(localStorage.getItem("forktail.gitAccounts"));
    } catch {
      return [];
    }
  });
  const [repositoryAccounts, setRepositoryAccounts] = useState<Record<string, RepositoryGitAccount>>({});
  const reportAccountState = useCallback(
    (path: string, account: RepositoryGitAccount) =>
      setRepositoryAccounts((current) => ({ ...current, [path]: account })),
    [],
  );
  useEffect(() => {
    try {
      localStorage.setItem("forktail.gitAccounts", JSON.stringify(gitAccounts));
    } catch {
      /* Account profiles remain usable for this session. */
    }
  }, [gitAccounts]);
  const desktop = isTauri();
  const {
    theme,
    setTheme,
    editorPreferences,
    setEditorPreferences,
    panelPreferences,
    setPanelPreferences,
    zoom,
    setZoom,
  } = useAppPreferences({ desktop });
  const [preferences] = useState(loadRepositoryPreferences);
  const [session, setSession] = useState<RepositoryTabsState>({ tabs: [], activePath: null });
  const [recent, setRecent] = useState(preferences.recent);
  const [restoring, setRestoring] = useState(desktop && preferences.session.paths.length > 0);
  const [restoreFailures, setRestoreFailures] = useState<{ path: string; error: string }[]>([]);
  const [openMode, setOpenMode] = useState<"open" | "clone" | "init">("open");
  const [path, setPath] = useState(preferences.lastPath);
  const [openingBusy, setOpeningBusy] = useState(false);
  const [dropping, setDropping] = useState(false);
  const [error, setError] = useState("");
  const [busyPaths, setBusyPaths] = useState<Set<string>>(new Set());
  const [groups, setGroups] = useState<RepoGroups>(() => {
    try {
      return readRepoGroups(localStorage.getItem("forktail.repoGroups"));
    } catch {
      return readRepoGroups(null);
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem("forktail.repoGroups", JSON.stringify(groups));
    } catch {
      /* Groups work for this session without storage. */
    }
  }, [groups]);
  const [home, setHome] = useState<Home>(() =>
    openingHome(panelPreferences.startView, [
      ...groups.groups.flatMap((group) => group.paths),
      ...preferences.session.paths,
    ]),
  );
  const showOpen = home !== null;
  const onWorkspace = home === "workspace";
  const onReviews = home === "reviews";
  const homeRef = useRef(home);
  homeRef.current = home;
  const activePathRef = useRef(session.activePath);
  activePathRef.current = session.activePath;
  const workspaceVisited = useRef(onWorkspace);
  if (onWorkspace) workspaceVisited.current = true;
  const reviewsVisited = useRef(false);
  if (onReviews) reviewsVisited.current = true;
  const beforeReviews = useRef<Home>(null);
  const [reviewed, setReviewed] = useState<SelectedRequest | null>(null);
  const setShowOpen = useCallback(
    (value: SetStateAction<boolean>) =>
      setHome((current) => ((typeof value === "function" ? value(current === "start") : value) ? "start" : null)),
    [],
  );
  const [workspaceRequest, setWorkspaceRequest] = useState<WorkspaceRequest | null>(null);
  const workspaceRequestSeq = useRef(0);
  const clearWorkspaceRequest = useCallback(() => setWorkspaceRequest(null), []);
  const [pendingOpen, setPendingOpen] = useState<{
    path: string;
    pipelineId?: number;
    view?: RepositoryView;
  } | null>(null);
  const [jump, setJump] = useState<RepositoryJump | null>(null);
  const jumpSeq = useRef(0);
  const clearJump = useCallback(() => setJump(null), []);
  const [locatedCount, setLocatedCount] = useState(0);
  const editors = useWorkspaceEditors();
  const [groupDialog, setGroupDialog] = useState<GroupDialogState | null>(null);
  const [groupViewOpen, setGroupViewOpen] = useState(false);
  const [environmentsOpen, setEnvironmentsOpen] = useState(false);
  const [composing, setComposing] = useState<ComposeStart | null>(null);
  const terminalCounts = useRef(new Map<string, number>());
  const reportTerminals = useCallback((path: string, count: number) => {
    if (count) terminalCounts.current.set(path, count);
    else terminalCounts.current.delete(path);
  }, []);
  const [pendingClose, setPendingClose] = useState<{ path?: string; replaceWith?: string; remove?: boolean } | null>(
    null,
  );
  const operations = useRef(new Set<string>());
  const opening = useRef(false);
  const busy = openingBusy || restoring;
  const repository = session.tabs.find((tab) => tab.repository.path === session.activePath)?.repository ?? null;

  const [tabStatus, setTabStatus] = useState<Record<string, TabStatus>>({});
  const reportStatus = useCallback(
    (path: string, status: TabStatus) =>
      setTabStatus((current) => {
        const previous = current[path];
        return previous &&
          previous.changes === status.changes &&
          previous.operation === status.operation &&
          previous.conflicts === status.conflicts
          ? current
          : { ...current, [path]: status };
      }),
    [],
  );
  const reportOperation = useCallback((path: string, pending: boolean) => {
    if (pending) operations.current.add(path);
    else operations.current.delete(path);
    setBusyPaths(new Set(operations.current));
  }, []);
  useEffect(() => {
    if (!restoring) setGroups((current) => followActivePath(current, session.activePath));
  }, [restoring, session.activePath]);
  const tabs = visibleTabs(session.tabs, groups);
  const environmentGroup = activeGroup(groups);
  const environmentRepositories = (environmentGroup?.paths ?? tabs.map((tab) => tab.repository.path)).map((path) => ({
    path,
    name: nameOf(path, session.tabs),
  }));
  const refreshRepository = useCallback(
    (path: string) =>
      setSession((current) => ({
        ...current,
        tabs: current.tabs.map((tab) => (tab.repository.path === path ? { ...tab, revision: tab.revision + 1 } : tab)),
      })),
    [],
  );
  // Fetches one, several or all open repositories side by side; a repository busy with another operation is skipped.
  async function fetchRepositories(paths: string[]) {
    const targets = session.tabs.filter(
      (tab) =>
        paths.includes(tab.repository.path) && !tab.repository.bare && !operations.current.has(tab.repository.path),
    );
    if (!targets.length) return;
    targets.forEach((tab) => reportOperation(tab.repository.path, true));
    const results = await Promise.allSettled(
      targets.map((tab) =>
        gitApi.fetch({ path: tab.repository.path, remote: null, prune: gitPreferences().autoPrune }),
      ),
    );
    targets.forEach((tab) => {
      reportOperation(tab.repository.path, false);
      refreshRepository(tab.repository.path);
    });
    const failed = results.flatMap((result, index) =>
      result.status === "rejected" ? [{ name: targets[index].repository.name, error: String(result.reason) }] : [],
    );
    const done = targets.length - failed.length;
    if (done) showToast({ text: t("groups.fetchCompleted", { count: done }) });
    for (const failure of failed)
      showToast({
        error: true,
        title: t("groups.fetchFailedIn", { name: failure.name }),
        text: message(failure.error.replace(/^Error: /, "")),
      });
  }

  useEffect(() => {
    if (!desktop || !preferences.session.paths.length) return;
    let active = true;
    opening.current = true;
    restoreRepositoryTabs(preferences.session, (path) => repositoriesApi.open({ path, defaultPath: null, language }))
      .then(({ state, failures }) => {
        if (!active) return;
        setSession(state);
        setRestoreFailures(failures);
        setHome((current) => afterRestore(current, state.tabs.length));
        const current = state.tabs.find((tab) => tab.repository.path === state.activePath)?.repository;
        setRecent((old) => {
          let next = state.tabs.reduce((entries, tab) => rememberRepository(entries, tab.repository), old);
          if (current) next = rememberRepository(next, current);
          return next;
        });
        if (current) setPath(current.path);
      })
      .finally(() => {
        if (active) {
          opening.current = false;
          setRestoring(false);
        }
      });
    return () => {
      active = false;
    };
    // Restore once; a language change must not reopen closed tabs.
  }, [desktop, preferences]);

  useEffect(() => {
    if (!desktop || restoring) return;
    try {
      localStorage.setItem(
        "forktail.repositorySession",
        JSON.stringify({ paths: session.tabs.map((tab) => tab.repository.path), activePath: session.activePath }),
      );
      localStorage.setItem("forktail.recentRepositories", JSON.stringify(recent));
      if (session.activePath) localStorage.setItem("forktail.lastRepositoryPath", session.activePath);
    } catch {
      /* Tabs also work when storage is unavailable. */
    }
  }, [desktop, restoring, session, recent]);

  function acceptRepository(result: Repository, requestedPath?: string) {
    setSession((current) => addRepositoryTab(current, result));
    setShowOpen(false);
    setPath(result.path);
    setError("");
    setRecent((current) =>
      rememberRepository(
        current.filter((entry) => entry.path !== requestedPath),
        result,
      ),
    );
  }
  const {
    cloneDraft,
    setCloneDraft,
    activeClone,
    cloneError,
    setCloneError,
    activeCloneRef,
    startClone,
    cancelActiveClone,
  } = useCloneJob({
    showOpen: home === "start",
    onWorkspace: onWorkspace || onReviews,
    openMode,
    session,
    desktop,
    acceptRepository,
    setSession,
    setRecent,
    setShowOpen,
    setPath,
    setOpenMode,
  });
  const [pipelineJump, setPipelineJump] = useState<(PipelineJumpTarget & { repositoryPath: string }) | null>(null);
  const pipelineJumpSeq = useRef(0);
  const clearPipelineJump = useCallback(() => setPipelineJump(null), []);
  const activateRef = useRef<(path: string) => void>(() => {});
  function activate(path: string) {
    if (busy) return;
    setSession((current) => activateRepositoryTab(current, path));
    setShowOpen(false);
    const result = session.tabs.find((tab) => tab.repository.path === path)?.repository;
    if (result) {
      setPath(path);
      setRecent((current) => rememberRepository(current, result));
    }
  }
  activateRef.current = activate;
  useEffect(() => {
    if (!desktop) return;
    const stop = listen<PushedRefs>("forktail-push", ({ payload }) => {
      void watchPushedPipelines(payload).catch((error) => console.warn("Pipeline discovery failed", error));
    });
    return () => {
      void stop.then((unlisten) => unlisten());
    };
  }, [desktop]);
  useEffect(() => {
    configurePipelineNotifier({
      translate: t,
      navigate: ({ repositoryPath, pipelineId, job }) => {
        activateRef.current(repositoryPath);
        setPipelineJump({ id: ++pipelineJumpSeq.current, repositoryPath, pipelineId, job });
      },
    });
    return () => configurePipelineNotifier({ navigate: null });
  }, [t]);
  function closeTab(path: string, confirmed = false) {
    if (busy || operations.current.has(path)) return;
    if (!confirmed && terminalCounts.current.has(path)) {
      setPendingClose({ path });
      return;
    }
    setPendingClose(null);
    let next = closeRepositoryTab(session, path);
    // The next tab comes from the same bar, so closing a tab never jumps to another group.
    const visible = visibleTabs(next.tabs, groups);
    const index = tabs.findIndex((tab) => tab.repository.path === path);
    if (session.activePath === path && visible.length)
      next = { ...next, activePath: visible[Math.min(Math.max(index, 0), visible.length - 1)].repository.path };
    setSession(next);
    if (!next.tabs.length) setHome((current) => (current === "workspace" ? current : "start"));
    else if (next.activePath && next.activePath !== session.activePath) {
      const repository = next.tabs.find((tab) => tab.repository.path === next.activePath)!.repository;
      setPath(repository.path);
      setRecent((current) => rememberRepository(current, repository));
      refreshRepository(repository.path);
    }
  }
  useEffect(() => {
    if (!desktop) return;
    let active = true,
      stop: (() => void) | undefined;
    void getCurrentWindow()
      .onCloseRequested((event) => {
        if (terminalCounts.current.size) {
          event.preventDefault();
          setPendingClose({});
        } else if (operations.current.size || activeCloneRef.current) {
          event.preventDefault();
          showToast({ text: t("window.finishOperationBeforeClose"), error: true });
        }
      })
      .then((unlisten) => {
        if (active) stop = unlisten;
        else unlisten();
      })
      .catch((error) => showToast({ text: String(error), error: true }));
    return () => {
      active = false;
      stop?.();
    };
  }, [desktop]);
  async function confirmClose() {
    if (
      !pendingClose ||
      busy ||
      (pendingClose.path ? operations.current.has(pendingClose.path) : operations.current.size > 0)
    )
      return;
    if (pendingClose.path && pendingClose.replaceWith) {
      void openRecentInTab(pendingClose.replaceWith, true);
      return;
    }
    if (pendingClose.path && pendingClose.remove) {
      setPendingClose(null);
      removeFromWorkspace(pendingClose.path, true);
      return;
    }
    if (pendingClose.path) {
      closeTab(pendingClose.path, true);
      return;
    }
    try {
      await getCurrentWindow().destroy();
    } catch (error) {
      showToast({ text: String(error), error: true });
    }
  }

  const { switchGroup, selectGroupRepository, saveGroup, deleteGroup } = useGroupActions({
    busy,
    onWorkspace: onWorkspace || onReviews,
    opening,
    groups,
    session,
    desktop,
    setOpeningBusy,
    setSession,
    setGroups,
    setShowOpen,
    setPath,
    activate,
    openRepository,
    setGroupDialog,
  });

  const toggleWorkspace = () => setHome((current) => toggledHome(current, !!repository));
  const requestWorkspace = (action: WorkspaceAction) => {
    setHome("workspace");
    setWorkspaceRequest({ id: ++workspaceRequestSeq.current, action });
  };
  useAppShortcuts({
    busy,
    showOpen,
    session,
    setShowOpen,
    toggleWorkspace,
    closeTab,
    desktop,
    refreshRepository,
    tabs,
    activate,
    groups,
    switchGroup,
  });

  async function openRepository(browse: boolean, requestedPath = path) {
    if (opening.current || busy || !desktop) return;
    opening.current = true;
    setOpeningBusy(true);
    setError("");
    try {
      const result = await repositoriesApi.open({
        path: browse ? null : requestedPath,
        defaultPath: repository?.path ?? (path || null),
        language,
      });
      if (result) acceptRepository(result, browse ? undefined : requestedPath);
    } catch (cause) {
      if (homeRef.current === "start") setError(String(cause));
      else showToast({ text: message(String(cause)), error: true });
    } finally {
      opening.current = false;
      setOpeningBusy(false);
    }
  }

  /** Opens a recent repository in place of the active tab, so the tab bar does not grow. */
  async function openRecentInTab(requestedPath: string, confirmed = false) {
    if (opening.current || busy || !desktop) return;
    const current = session.activePath;
    if (session.tabs.some((tab) => tab.repository.path === requestedPath) || !current) {
      selectGroupRepository(requestedPath);
      return;
    }
    if (operations.current.has(current)) return;
    if (!confirmed && terminalCounts.current.has(current)) {
      setPendingClose({ path: current, replaceWith: requestedPath });
      return;
    }
    setPendingClose(null);
    opening.current = true;
    setOpeningBusy(true);
    try {
      const result = await repositoriesApi.open({ path: requestedPath, defaultPath: current, language });
      if (!result) return;
      setSession((state) => replaceRepositoryTab(state, current, result));
      setShowOpen(false);
      setPath(result.path);
      setError("");
      setRecent((entries) =>
        rememberRepository(
          entries.filter((entry) => entry.path !== requestedPath),
          result,
        ),
      );
    } catch (cause) {
      showToast({ text: message(String(cause)), error: true });
    } finally {
      opening.current = false;
      setOpeningBusy(false);
    }
  }

  useEffect(() => {
    if (!pendingOpen || busy) return;
    const { path, pipelineId, view } = pendingOpen;
    setPendingOpen(null);
    selectGroupRepository(path);
    if (pipelineId !== undefined)
      setPipelineJump({ id: ++pipelineJumpSeq.current, repositoryPath: path, pipelineId, job: null });
    if (view) setJump({ id: ++jumpSeq.current, repositoryPath: path, view });
  }, [pendingOpen, busy]);

  function removeFromWorkspace(path: string, confirmed = false) {
    if (busy || operations.current.has(path)) {
      showToast({ text: t("dashboard.busy") });
      return;
    }
    if (!confirmed && terminalCounts.current.has(path)) {
      setPendingClose({ path, remove: true });
      return;
    }
    const before = groups;
    const tab = session.tabs.find((entry) => entry.repository.path === path);
    setGroups(followActivePath(removeRepoPath(groups, path), session.activePath));
    if (tab) closeTab(path, true);
    showToast({
      text: t("dashboard.removed", { name: nameOf(path, session.tabs) }),
      action: {
        label: "commit.undo",
        run: () => {
          setGroups((current) => followActivePath(restoreRepoPath(current, before, path), activePathRef.current));
          if (tab)
            setSession((current) =>
              current.tabs.some((entry) => entry.repository.path === path)
                ? current
                : { tabs: [...current.tabs, tab], activePath: current.activePath ?? path },
            );
        },
      },
    });
  }

  async function locateRepository(path: string) {
    const name = nameOf(path, session.tabs);
    try {
      const parent = path.replace(/[\\/]+[^\\/]+[\\/]*$/, "");
      const found = await repositoriesApi.open({ path: null, defaultPath: parent || null, language });
      if (!found || found.path === path) return;
      setGroups((current) => replaceRepoPath(current, path, found.path));
      setSession((current) => moveRepositoryTab(current, path, found));
      setRecent((current) =>
        current.some((entry) => entry.path === path)
          ? rememberRepository(
              current.filter((entry) => entry.path !== path),
              found,
            )
          : current,
      );
      try {
        moveSavedProject(path, found.path);
      } catch {
        showToast({ text: t("dashboard.moveFailed", { name }), error: true });
      }
      setLocatedCount((count) => count + 1);
      showToast({ text: t("dashboard.located", { name: found.name, path: found.path }) });
    } catch (cause) {
      showToast({ text: message(String(cause)), error: true });
    }
  }

  const openDropped = useRef(openRepository);
  openDropped.current = openRepository;
  useEffect(() => {
    if (!desktop || home !== "start") return;
    let stop: (() => void) | undefined,
      active = true;
    void getCurrentWebview()
      .onDragDropEvent(({ payload }) => {
        setDropping(payload.type === "over" || payload.type === "enter");
        if (!busy && payload.type === "drop" && payload.paths[0]) {
          setOpenMode("open");
          void openDropped.current(false, payload.paths[0]);
        }
      })
      .then((unlisten) => {
        if (active) stop = unlisten;
        else unlisten();
      })
      .catch(() => {});
    return () => {
      active = false;
      stop?.();
      setDropping(false);
    };
  }, [desktop, home, busy]);

  const viewGroup = t("menu.view");
  const { appUpdate, runUpdateDownload, updateCommand } = useUpdateActions({ viewGroup, desktop });
  const { diagnosticsCommands } = useDiagnosticsCommands({ desktop });
  const sections = workspaceSections(
    groups.groups,
    restoring ? preferences.session.paths : session.tabs.map((tab) => tab.repository.path),
    (path) => nameOf(path, session.tabs),
  );
  const reportFailure = (cause: unknown) =>
    showToast({ text: message(String(cause).replace(/^Error: /, "")), error: true });
  const inbox = useMergeRequestInbox({
    repositories: sections.flatMap(({ repositories }) => repositories),
    open: onWorkspace || environmentsOpen || onReviews || !!composing,
  });
  const profiles = useMemo(() => loadProjectProfiles(), [environmentsOpen, locatedCount, onReviews]);
  const openReviews = () => {
    if (homeRef.current !== "reviews") beforeReviews.current = homeRef.current;
    setHome("reviews");
  };
  const closeReviews = () => setHome(leftReviews(beforeReviews.current, !!repository));
  const showMergeRequest = (selected: SelectedRequest) => {
    setEnvironmentsOpen(false);
    setReviewed(selected);
    openReviews();
  };
  const openMergeRequest = (path: string, iid: number) => showMergeRequest({ path, iid });
  const openHostUrl = (url: string, { provider, instance }: HostTarget) => openLink({ provider, url, instance });
  const composer = useRequestComposer({
    setComposing,
    inbox,
    profiles,
    onShow: showMergeRequest,
    onOpenUrl: openHostUrl,
    onConnect: connectHost,
  });
  const paletteCommands: Command[] = [
    ...workspaceCommands({
      t,
      shown: onWorkspace,
      repositories: sections.flatMap(({ repositories }) => repositories),
      editors,
      onShow: () => setHome("workspace"),
      onRequest: requestWorkspace,
      onEditor: (path, editor) => void openInExternalEditor(path, undefined, editor.command).catch(reportFailure),
      onTerminal: (path) => void openInExternalTerminal(path).catch(reportFailure),
    }),
    {
      id: "zoom-in",
      label: t("zoom.in"),
      group: viewGroup,
      icon: "plus",
      shortcut: [modifierKey, "+"],
      disabled: zoom >= zoomLevels[zoomLevels.length - 1],
      disabledReason: t("zoom.alreadyMax"),
      run: () => setZoom((current) => stepZoom(current, 1)),
    },
    {
      id: "zoom-out",
      label: t("zoom.out"),
      group: viewGroup,
      icon: "minus",
      shortcut: [modifierKey, "-"],
      disabled: zoom <= zoomLevels[0],
      disabledReason: t("zoom.alreadyMin"),
      run: () => setZoom((current) => stepZoom(current, -1)),
    },
    themePaletteCommand(theme, setTheme, t, viewGroup),
    {
      id: "zoom-reset",
      label: t("zoom.reset"),
      group: viewGroup,
      icon: "undo-2",
      shortcut: [modifierKey, "0"],
      disabled: zoom === defaultZoom,
      disabledReason: t("zoom.alreadyDefault"),
      run: () => setZoom(defaultZoom),
    },
    {
      id: "fetch-all-repositories",
      label: t("tabs.fetchAll", { count: session.tabs.length }),
      group: t("menu.goTo"),
      icon: "refresh-cw",
      disabled: !session.tabs.length || busy,
      run: () => void fetchRepositories(session.tabs.map((tab) => tab.repository.path)),
    },
    {
      id: "open-recent",
      label: t("repository.openRecent"),
      group: t("menu.goTo"),
      icon: "folder-open",
      placeholder: t("repository.searchRecent"),
      empty: t("repository.noOtherRecent"),
      disabled: busy || !desktop || !recent.some((entry) => entry.path !== session.activePath),
      disabledReason: t("repository.noOtherRecent"),
      run: () => {},
      items: () =>
        recent
          .filter((entry) => entry.path !== session.activePath)
          .map((entry) => {
            const open = session.tabs.some((tab) => tab.repository.path === entry.path);
            return {
              id: `recent:${entry.path}`,
              label: entry.name,
              detail: [
                open ? t("repository.alreadyOpenInTab") : entry.branch,
                entry.openedAt ? formatRelativeTime(entry.openedAt, locale) : "",
              ]
                .filter(Boolean)
                .join(" · "),
              search: entry.path,
              icon: "folder-git-2",
              run: () => void openRecentInTab(entry.path),
            };
          }),
    },
    ...(repository
      ? [
          {
            id: "close",
            label: t("tabs.closeRepository", { name: repository.name }),
            icon: "x",
            disabled: busy || busyPaths.has(repository.path),
            run: () => closeTab(repository.path),
          },
        ]
      : []),
    {
      id: "group-new",
      label: t("groups.newEllipsis"),
      group: t("groups.title"),
      icon: "layers",
      disabled: busy,
      run: () => setGroupDialog({ group: null }),
    },
    ...(activeGroup(groups)
      ? [
          {
            id: "group-edit",
            label: t("groups.editEllipsis", { name: activeGroup(groups)!.name }),
            group: t("groups.title"),
            icon: "square-pen",
            disabled: busy,
            run: () => setGroupDialog({ group: activeGroup(groups) }),
          },
        ]
      : []),
    {
      id: "group-view",
      label: groupViewOpen ? t("groups.hideView") : t("groups.showView"),
      group: viewGroup,
      icon: "layers",
      disabled: !repository,
      disabledReason: t("groups.openRepositoryForView"),
      run: () => setGroupViewOpen((value) => !value),
    },
    {
      id: "environments",
      label: t("environments.menu"),
      group: t("groups.title"),
      icon: "cloud",
      disabled: busy || !environmentRepositories.length,
      disabledReason: t("environments.noRepositories"),
      run: () => setEnvironmentsOpen(true),
    },
    {
      id: "merge-requests",
      label: t(wordingKey(inbox.wording, "mergeRequests.title")),
      group: t("groups.title"),
      icon: "git-pull-request",
      run: openReviews,
    },
    ...(showOpen
      ? [
          {
            id: "create-merge-request",
            label: t(wordingKey(inbox.wording, "mergeRequests.compose.menu")),
            group: t("groups.title"),
            icon: "git-pull-request" as const,
            run: () => setComposing({ path: null }),
          },
        ]
      : []),
    ...groups.groups
      .filter((group) => group.id !== groups.activeId)
      .map((group) => ({
        id: `group:${group.id}`,
        label: t("groups.switchTo", { name: group.name }),
        group: t("groups.title"),
        icon: "layers",
        disabled: busy,
        run: () => void switchGroup(group.id),
      })),
    ...session.tabs
      .filter((tab) => tab.repository.path !== session.activePath)
      .map((tab) => ({
        id: `switch:${tab.repository.path}`,
        label: t("tabs.switchTo", { name: tab.repository.name }),
        group: t("menu.goTo"),
        icon: "folder-git-2",
        shortcut: ["Ctrl", "Tab"],
        disabled: busy,
        run: () => activate(tab.repository.path),
      })),
    ...(UPDATES_ENABLED ? [updateCommand] : []),
    ...diagnosticsCommands,
  ];
  // The start page has no repository to act on: it offers opening one, tabs, groups, zoom and settings.
  const repositoryGroup = t("common.repository");
  const buildStartCommands = (): Command[] => [
    {
      id: "start-open",
      label: t("repository.openLocalEllipsis"),
      group: repositoryGroup,
      icon: "folder-open",
      disabled: busy || !desktop,
      disabledReason: t("repository.openDesktopAppHint"),
      run: () => {
        setOpenMode("open");
        void openRepository(true);
      },
    },
    {
      id: "start-recent",
      label: t("repository.openRecent"),
      group: repositoryGroup,
      icon: "folder-git-2",
      placeholder: t("repository.searchRecent"),
      empty: t("repository.noRecent"),
      disabled: busy || !desktop || !recent.length,
      disabledReason: t("repository.noRecent"),
      run: () => {},
      items: () =>
        recent.map((entry) => {
          const open = session.tabs.some((tab) => tab.repository.path === entry.path);
          return {
            id: `recent:${entry.path}`,
            label: entry.name,
            detail: [
              open ? t("repository.alreadyOpenInTab") : entry.branch,
              entry.openedAt ? formatRelativeTime(entry.openedAt, locale) : "",
            ]
              .filter(Boolean)
              .join(" · "),
            search: entry.path,
            icon: "folder-git-2",
            run: () => {
              if (open) activate(entry.path);
              else void openRepository(false, entry.path);
            },
          };
        }),
    },
    {
      id: "start-clone",
      label: t("clone.repositoryEllipsis"),
      group: repositoryGroup,
      icon: "arrow-down-to-line",
      disabled: busy,
      run: () => {
        setOpenMode("clone");
        setShowOpen(true);
      },
    },
    {
      id: "start-init",
      label: t("init.repositoryEllipsis"),
      group: repositoryGroup,
      icon: "file-plus",
      disabled: busy,
      run: () => {
        setOpenMode("init");
        setShowOpen(true);
      },
    },
    ...(repository
      ? [
          {
            id: "start-return",
            label: t("repository.returnToName", { name: repository.name }),
            group: t("menu.goTo"),
            icon: "arrow-left",
            disabled: busy,
            run: () => setShowOpen(false),
          },
        ]
      : []),
    ...paletteCommands.filter((command) =>
      /^(workspace|zoom-|theme$|switch:|group-new|group-edit|group:|environments$|merge-requests$|create-merge-request$|app-update$|diagnostics-)/.test(
        command.id,
      ),
    ),
    { id: "settings", label: t("settings.title"), icon: "settings-2", run: () => openSettings() },
  ];

  // On macOS the window has no title bar: tabs and actions share one row beside the traffic lights.
  const macTitleBar =
    desktop && typeof navigator !== "undefined" && /Mac/.test(navigator.platform || navigator.userAgent);
  return (
    <div className={`app-shell ${repository ? "workspace-shell" : ""}${macTitleBar ? " mac-title-bar" : ""}`}>
      {(settingsOpen || typeof document === "undefined") && (
        <ThemeSettings
          open={settingsOpen}
          onClose={() => setSettingsOpen(false)}
          selected={theme}
          onChange={setTheme}
          editorPreferences={editorPreferences}
          onEditorPreferencesChange={setEditorPreferences}
          panelPreferences={panelPreferences}
          onPanelPreferencesChange={setPanelPreferences}
          gitAccounts={gitAccounts}
          onGitAccountsChange={setGitAccounts}
          currentGitAccount={repository && !showOpen ? (repositoryAccounts[repository.path] ?? null) : null}
          repositoryPaths={[
            ...new Set([...session.tabs.map((tab) => tab.repository.path), ...recent.map((entry) => entry.path)]),
          ]}
          initialSection={settingsSection}
          reviewGroups={groups.groups}
          reviewProjects={inbox.projects}
          zoom={zoom}
          onZoomChange={setZoom}
        />
      )}
      <AppHeader
        session={session}
        groups={groups}
        busy={busy}
        switchGroup={switchGroup}
        activate={activate}
        setGroupDialog={setGroupDialog}
        openEnvironments={environmentRepositories.length ? () => setEnvironmentsOpen(true) : null}
        tabs={tabs}
        tabStatus={tabStatus}
        home={home}
        onWorkspace={toggleWorkspace}
        mergeRequests={
          inbox.connected
            ? {
                waiting: inboxEntries(inbox.projects ?? [], "waiting", profiles).length,
                wording: inbox.wording,
                onOpen: onReviews ? closeReviews : openReviews,
              }
            : null
        }
        busyPaths={busyPaths}
        closeTab={closeTab}
        fetchRepositories={fetchRepositories}
        panelPreferences={panelPreferences}
        setPanelPreferences={setPanelPreferences}
        activeClone={activeClone}
        openMode={openMode}
        setOpenMode={setOpenMode}
        setShowOpen={setShowOpen}
        repository={repository}
        desktop={desktop}
        appUpdate={appUpdate}
        runUpdateDownload={runUpdateDownload}
        openSettings={openSettings}
      />
      <main className={repository || onWorkspace || onReviews ? "has-repository" : undefined}>
        {restoreFailures.length > 0 && (
          <ToastSlot>
            <aside className="session-warning" role="alert">
              <div>
                <strong>{t("session.someRepositoriesUnavailable")}</strong>
                <ul>
                  {restoreFailures.map((failure) => (
                    <li key={failure.path}>
                      <code>{failure.path}</code>
                      <p>{message(failure.error)}</p>
                    </li>
                  ))}
                </ul>
              </div>
              <button
                className="icon-button"
                aria-label={t("common.close")}
                title={t("common.close")}
                onClick={() => setRestoreFailures([])}
              >
                <Icon name="x" size={14} />
              </button>
            </aside>
          </ToastSlot>
        )}
        {workspaceVisited.current && (
          <WorkspacePanel
            active={onWorkspace}
            sections={sections}
            profilesRevision={`${environmentsOpen} ${locatedCount}`}
            editors={editors}
            request={workspaceRequest}
            inbox={inbox}
            onOpenRequest={openMergeRequest}
            isBusy={(path) => operations.current.has(path)}
            onRequestHandled={clearWorkspaceRequest}
            onOperation={reportOperation}
            onRefreshPath={refreshRepository}
            onOpen={(path) => setPendingOpen({ path })}
            onOpenPipeline={(path, pipelineId) => setPendingOpen({ path, pipelineId })}
            onShow={(path, view) => setPendingOpen({ path, view })}
            onAdd={(targetId) => setGroupDialog({ group: null, adding: { targetId } })}
            onOpenRepository={() => {
              setOpenMode("open");
              setShowOpen(true);
            }}
            onConnect={() => connectHost("both")}
            onLocate={(path) => void locateRepository(path)}
            onRemove={removeFromWorkspace}
          />
        )}
        {reviewsVisited.current && (
          <HostScope wording={inbox.wording}>
            <MergeRequestPage
              active={onReviews}
              inbox={inbox}
              profiles={profiles}
              preferences={editorPreferences}
              groups={groups.groups}
              selected={reviewed}
              onSelect={setReviewed}
              onShow={showMergeRequest}
              onOpenUrl={({ url: projectUrl, target: { provider, instance } }, iid, url) =>
                openLink({
                  provider,
                  url,
                  instance,
                  project: projectUrl,
                  page: provider === "github" ? `pull/${iid}` : `-/merge_requests/${iid}`,
                })
              }
              onCreate={() => setComposing({ path: null })}
              onSettings={() => connectHost(inbox.wording)}
              onReviewSettings={() => openSettings("review")}
              onMerged={({ path, target: { provider } }, { iid, source_branch, target_branch }, sourceKept) => {
                const local = session.tabs.some((tab) => tab.repository.path === path);
                const merged = t(wordingKey(provider, "mergeRequests.merged"), { iid, target: target_branch });
                showToast({
                  ...(sourceKept
                    ? { title: merged, text: t("pullRequests.sourceKept", { branch: source_branch }) }
                    : { text: merged }),
                  action: local
                    ? { label: t("mergeRequests.fetch"), run: () => void fetchRepositories([path]) }
                    : undefined,
                });
                void inbox.refresh();
              }}
              onClose={closeReviews}
            />
          </HostScope>
        )}
        {home === "start" && (
          <StartPanel
            dropping={dropping}
            busy={busy}
            openMode={openMode}
            setOpenMode={setOpenMode}
            activeClone={activeClone}
            setCloneError={setCloneError}
            desktop={desktop}
            openRepository={openRepository}
            openingBusy={openingBusy}
            restoring={restoring}
            session={session}
            recent={recent}
            cloneDraft={cloneDraft}
            setCloneDraft={setCloneDraft}
            cloneError={cloneError}
            startClone={startClone}
            cancelActiveClone={cancelActiveClone}
            repository={repository}
            setShowOpen={setShowOpen}
            acceptRepository={acceptRepository}
            tabStatus={tabStatus}
            activate={activate}
            setRecent={setRecent}
            error={error}
          />
        )}
        {session.tabs.length > 0 && (
          <FileViewProvider repositoryPath={session.activePath ?? session.tabs[0].repository.path}>
            {session.tabs.map((tab, index) => (
              <div
                id={`repository-panel-${index}`}
                key={tab.repository.path}
                className="repository-workspace"
                role="tabpanel"
                aria-labelledby={`repository-tab-${index}`}
                hidden={showOpen || session.activePath !== tab.repository.path}
              >
                <RepositoryWorkspace
                  groupViewOpen={groupViewOpen}
                  onGroupViewChange={setGroupViewOpen}
                  groupView={
                    !showOpen && session.activePath === tab.repository.path ? (
                      <GroupPanel
                        state={groups}
                        tabs={session.tabs}
                        activePath={session.activePath}
                        busyPaths={busyPaths}
                        revision={tab.revision}
                        onSelect={selectGroupRepository}
                        onSwitch={(id) => void switchGroup(id)}
                        onNew={() => setGroupDialog({ group: null })}
                        onEdit={(group) => setGroupDialog({ group })}
                        onDelete={deleteGroup}
                        onOperation={reportOperation}
                        onRefreshPath={refreshRepository}
                      />
                    ) : null
                  }
                  onTerminalStateChange={reportTerminals}
                  active={!showOpen && session.activePath === tab.repository.path}
                  onOperationChange={reportOperation}
                  onStatusChange={reportStatus}
                  paletteCommands={paletteCommands}
                  onAccountStateChange={reportAccountState}
                  onSettings={openSettings}
                  editorPreferences={editorPreferences}
                  onWordWrapChange={(wordWrap) => setEditorPreferences((current) => ({ ...current, wordWrap }))}
                  commitPanelInMenu={panelPreferences.commitPanelInMenu}
                  compactGraph={panelPreferences.compactGraph}
                  headerToolbar={panelPreferences.singleRowHeader}
                  gitAccounts={gitAccounts}
                  repositoryPath={tab.repository.path}
                  repositoryName={tab.repository.name}
                  initialBranch={tab.repository.branch}
                  gitDir={tab.repository.gitDir}
                  bare={tab.repository.bare}
                  refreshRevision={tab.revision}
                  onRefresh={() => refreshRepository(tab.repository.path)}
                  onOpen={() => setShowOpen(true)}
                  onOpenRepository={selectGroupRepository}
                  onOpenRepositoryInPlace={(path) => void openRecentInTab(path)}
                  pipelineJump={pipelineJump?.repositoryPath === tab.repository.path ? pipelineJump : null}
                  onPipelineJumpHandled={clearPipelineJump}
                  jump={jump?.repositoryPath === tab.repository.path ? jump : null}
                  onJumpHandled={clearJump}
                  onCreateRequest={(start) => setComposing({ path: tab.repository.path, ...start })}
                  onShowRequests={openReviews}
                  onConnectHost={connectHost}
                  onPushed={(push) => void composer.afterPush(tab.repository.path, push)}
                />
              </div>
            ))}
          </FileViewProvider>
        )}
        {groupDialog && (
          <GroupDialog
            group={groupDialog.group}
            adding={groupDialog.adding && { groups: groups.groups, targetId: groupDialog.adding.targetId }}
            tabs={session.tabs}
            onSave={saveGroup}
            onClose={() => setGroupDialog(null)}
          />
        )}
        {environmentsOpen && (
          <EnvironmentBoard
            groupName={environmentGroup?.name ?? null}
            repositories={environmentRepositories}
            busyPaths={busyPaths}
            onOperation={reportOperation}
            onRefreshPath={refreshRepository}
            onClose={() => setEnvironmentsOpen(false)}
            waiting={waitingFor(inbox.projects ?? [], profiles)}
            hostOf={(path) =>
              inbox.projects?.find(({ clones }) => clones.includes(path))?.target.provider ?? inbox.wording
            }
            onOpenRequest={openMergeRequest}
            onPromote={(path, pair) => setComposing({ path, ...pair, promotion: true })}
          />
        )}
        {composer.choice && (
          <HostScope wording={composer.choice.place.target.provider}>
            <PushedRequests
              branch={composer.choice.branch}
              requests={composer.choice.requests}
              onOpen={(request) => composer.choice && composer.openPushed(composer.choice.place, request)}
              onClose={composer.closeChoice}
            />
          </HostScope>
        )}
        {composing && (
          <HostScope wording={inbox.wording}>
            <MergeRequestComposer
              start={composing}
              projects={sections.flatMap(({ repositories }) => repositories)}
              profiles={profiles}
              preferences={editorPreferences}
              onOpen={composer.open}
              onCreated={composer.created}
              onOpenUrl={openHostUrl}
              onSettings={connectHost}
              onClose={() => setComposing(null)}
            />
          </HostScope>
        )}
        {home === "start" && !session.tabs.length && !restoring && !recent.length && openMode === "open" && (
          <aside className="empty-state">
            <BrandMark size={32} />
            <h2>{t("repository.noneOpen")}</h2>
            <p>{t("welcome.description")}</p>
          </aside>
        )}
      </main>
      {pendingClose && (
        <ConfirmDialog
          title={t("window.terminateTerminalsTitle")}
          description={t("window.terminateTerminalsDescription")}
          confirm={t("window.terminateAndClose")}
          busy={busy || (pendingClose.path ? busyPaths.has(pendingClose.path) : busyPaths.size > 0)}
          onConfirm={() => void confirmClose()}
          onClose={() => setPendingClose(null)}
        />
      )}
      <CommandPalette
        active={onWorkspace || onReviews || ((showOpen || !repository) && !restoring)}
        commands={buildStartCommands}
      />
      <Toasts />
      <LinkProblem onSettings={() => connectHost("gitlab")} />
    </div>
  );
}

export default App;
