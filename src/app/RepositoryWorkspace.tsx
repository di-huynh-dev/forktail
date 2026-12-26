import { useI18n } from "@/core/i18n/i18n";
import type { TabStatus } from "@/pages/repositories/components/RepositoryTabs";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useEffectEvent,
  useId,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type CSSProperties,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import historyApi from "@/pages/history/services/api";
import { RepositorySidebar } from "@/app/components/RepositorySidebar";
import HistoryGraph from "@/pages/history/components/HistoryGraph";
import WorktreePanel from "@/pages/changes/components/WorktreePanel";
import DiffPanel from "@/pages/changes/components/DiffPanel";
import FileEditor, { FileDialog, type FileDraft, type FileRequest } from "@/pages/changes/components/FileEditor";
import FilePickerDialog from "@/pages/changes/components/FilePickerDialog";
import type { EditorPreferences } from "@/core/preferences/editor-preferences";
import type { GitAccount, RepositoryGitAccount } from "@/pages/settings/utils/git-accounts";
import GitAccountSelector from "@/pages/settings/components/GitAccountSelector";
import type { SettingsSection } from "./settings-sections";
import { RepositoryLayoutProvider, useLayoutValue } from "@/core/preferences/LayoutPreferences";
import ResizeHandle from "@/core/components/layout/ResizeHandle";
import { useAppUpdate } from "@/core/services/app-updater";
import { readGraphVisibility, isHiddenGraphSelection, branchColorIndex, remoteBranchName } from "@/core/git/graph";
import type { FileSelection, WorktreeChanges } from "@/core/git/worktree";
import { worktreeFamily } from "@/core/git/worktrees";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import ErrorBoundary from "@/core/components/feedback/ErrorBoundary";
import { useRepositoryHost } from "@/core/hosting/use-repository-host";
import { wordingKey, type HostWording } from "@/core/hosting/wording";
import { NavigationRail } from "@/app/components/NavigationRail";
import CommandPalette, {
  modifierKey,
  paletteEvent,
  type Command,
} from "@/core/components/command-palette/CommandPalette";
import PushButton from "@/pages/branches/components/PushButton";
import PullButton from "@/pages/branches/components/PullButton";
import CommitDetailsPanel from "@/pages/history/components/CommitDetailsPanel";
import { pinRef, renamePin, togglePin, updatePins, usePinnedBranches } from "@/pages/branches/utils/pinned-branches";
import BranchDialog, { type BranchRequest } from "@/pages/branches/components/BranchDialog";
import BranchWorktreeDialog from "@/pages/branches/components/BranchWorktreeDialog";
import useWorktrees from "@/pages/branches/components/WorktreeControls";
import CheckoutStashDialog from "@/pages/branches/components/CheckoutStashDialog";
import DeleteBranchesDialog from "@/pages/branches/components/DeleteBranchesDialog";
import RemoteDialog from "@/pages/branches/components/RemoteDialog";
import { ForkDialog, MergeRequestsDialog } from "@/pages/branches/components/GitLabRemoteDialogs";
import UpstreamDialog from "@/pages/branches/components/UpstreamDialog";
import ConfirmDialog from "@/core/components/feedback/ConfirmDialog";
import RewordDialog from "@/pages/history/components/RewordDialog";
import SquashDialog from "@/pages/history/components/SquashDialog";
import CommitExplanationDialog from "@/pages/history/components/CommitExplanationDialog";
import useStashes from "@/pages/branches/components/StashControls";
import useTags from "@/pages/branches/components/TagControls";
import useCommitOperation from "@/pages/history/components/CommitOperationControls";
import useUndo from "@/core/components/undo/UndoControls";
import { showToast } from "@/core/components/feedback/Toasts";
import { openInExternalEditor, openInExternalTerminal, openWithDefaultApp } from "@/core/services/external-tools";
import type { ComposeStart } from "@/pages/merge-requests/types/compose.types";
import type { BranchPush } from "@/app/hooks/use-request-composer";
import type { CompareStart } from "@/pages/compare/types/compare.types";
import type { RepositoryJump, RepositoryView } from "@/core/types/git.types";
import { defaultCompare } from "@/pages/compare/utils/compare";
import type { PipelineJumpTarget } from "@/pages/pipelines/types/pipelines.types";
import "@/pages/workflows/components/Workflows.css";
import "@/pages/security/components/Security.css";
import "./RepositoryWorkspace.css";
import type { BranchKey, RemoteInfo } from "@/pages/branches/types/branches.types";
import { useRailDrag } from "@/app/hooks/use-rail-drag";
import { useBranchMenus } from "@/app/hooks/use-branch-menus";
import { useWorkspaceKeys } from "@/app/hooks/use-workspace-keys";
import { useAutoFetch } from "@/app/hooks/use-auto-fetch";
import { useBranchOperations } from "@/app/hooks/use-branch-operations";
import { useRepositoryAccount } from "@/app/hooks/use-repository-account";
import { useSidebarLayout } from "@/app/hooks/use-sidebar-layout";
import { useRepositoryState } from "@/app/hooks/use-repository-state";
import { useTerminalTools } from "@/app/hooks/use-terminal-tools";
import { useWorkspaceViews } from "@/app/hooks/use-workspace-views";
import { requestsButton } from "@/app/utils/requests-button";
import { WorkflowQuickMenu } from "@/app/components/WorkflowQuickMenu";
import { RepositoryMenu } from "@/app/components/RepositoryMenu";
import { WorkspaceStatusBar } from "@/app/components/WorkspaceStatusBar";

const CompareDialog = lazy(() => import("@/pages/compare/components/CompareDialog"));
const GitLabPipelines = lazy(() => import("@/pages/pipelines/components/GitLabPipelines"));
const WorkflowsPanel = lazy(() => import("@/pages/workflows/components/WorkflowsPanel"));
const SecurityPanel = lazy(() => import("@/pages/security/components/SecurityPanel"));
const TerminalPanel = lazy(() => import("@/pages/terminal/components/TerminalPanel"));

export default function RepositoryWorkspace(props: ComponentProps<typeof RepositoryWorkspaceContent>) {
  return (
    <RepositoryLayoutProvider key={props.repositoryPath} repositoryPath={props.repositoryPath}>
      <RepositoryWorkspaceContent {...props} />
    </RepositoryLayoutProvider>
  );
}

function RepositoryWorkspaceContent({
  repositoryPath,
  repositoryName,
  initialBranch,
  gitDir,
  bare,
  refreshRevision,
  onRefresh,
  onOpen,
  onOpenRepository,
  onOpenRepositoryInPlace,
  onSettings,
  editorPreferences,
  onWordWrapChange,
  commitPanelInMenu = false,
  compactGraph = false,
  headerToolbar = true,
  gitAccounts = [],
  paletteCommands = [],
  active = true,
  groupView = null,
  groupViewOpen = false,
  onGroupViewChange,
  onOperationChange,
  onStatusChange,
  onAccountStateChange,
  onTerminalStateChange,
  pipelineJump = null,
  onPipelineJumpHandled,
  jump = null,
  onJumpHandled,
  onCreateRequest,
  onShowRequests,
  onConnectHost,
  onPushed,
}: {
  onTerminalStateChange?: (path: string, count: number) => void;
  active?: boolean;
  groupView?: ReactNode;
  groupViewOpen?: boolean;
  onGroupViewChange?: (open: boolean) => void;
  headerToolbar?: boolean;
  paletteCommands?: Command[];
  commitPanelInMenu?: boolean;
  compactGraph?: boolean;
  onOperationChange?: (path: string, busy: boolean) => void;
  onStatusChange?: (path: string, status: TabStatus) => void;
  onSettings?: (section?: SettingsSection) => void;
  editorPreferences: EditorPreferences;
  onWordWrapChange?: (wordWrap: boolean) => void;
  gitAccounts?: GitAccount[];
  onAccountStateChange?: (path: string, account: RepositoryGitAccount) => void;
  repositoryPath: string;
  repositoryName: string;
  initialBranch: string | null;
  gitDir: string;
  bare: boolean;
  refreshRevision: number;
  onRefresh: () => void;
  onOpen: () => void;
  onOpenRepository?: (path: string) => void;
  onOpenRepositoryInPlace?: (path: string) => void;
  pipelineJump?: PipelineJumpTarget | null;
  onPipelineJumpHandled?: () => void;
  jump?: RepositoryJump | null;
  onJumpHandled?: () => void;
  onCreateRequest?: (start: Omit<ComposeStart, "path">) => void;
  onShowRequests?: () => void;
  onConnectHost?: (wording: HostWording) => void;
  onPushed?: (push: BranchPush) => void;
}) {
  const { t, message } = useI18n();
  const workspace = useRef<HTMLDivElement>(null);
  const {
    pipelinesOpen,
    setPipelinesOpen,
    hasFailedPipelineAlert,
    hasPassedPipelineAlert,
    hasWatchedPipeline,
    workflowsOpen,
    setWorkflowsOpen,
    workflowList,
    setWorkflowList,
    launchWorkflowId,
    setLaunchWorkflowId,
    activeWorkflowRun,
    setActiveWorkflowRun,
    securityOpen,
    securityScanning,
    setSecurityScanning,
    quickRunMenu,
    overlayOpen,
    showPipelines,
    showWorkflows,
    showSecurity,
    openWorkflowRun,
    leavePipelines,
    closePipelines,
    closeWorkflows,
    closeSecurity,
  } = useWorkspaceViews({ repositoryPath, active, pipelineJump, bare, refreshRevision, workspace });
  const {
    toolView,
    toolCommands,
    setToolCommands,
    showToolView,
    reportTerminals,
    terminalTrigger,
    terminalOpen,
    setTerminalOpen,
    terminalCreated,
    toggleTerminal,
  } = useTerminalTools({ onTerminalStateChange, repositoryPath, onRefresh, active });
  const sidebarId = useId();
  const [visibility, setVisibility] = useState(() => {
    try {
      return readGraphVisibility(localStorage.getItem(`forktail.graphVisibility:${repositoryPath}`));
    } catch {
      return readGraphVisibility(null);
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(`forktail.graphVisibility:${repositoryPath}`, JSON.stringify(visibility));
    } catch {
      /* Visibility controls also work without storage. */
    }
  }, [repositoryPath, visibility]);
  const [diffMaximized, setDiffMaximized] = useState(false);
  const [repositorySize, setRepositorySize] = useLayoutValue("repositorySize");
  const [detailsSize, setDetailsSize] = useLayoutValue("detailsSize");
  const [commitPanelOpen, setCommitPanelOpen] = useLayoutValue("commitPanelOpen");
  const [selection, setSelection] = useState<FileSelection | null>(null);
  const [fileRequest, setFileRequest] = useState<FileRequest | null>(null);
  const [fileDraft, setFileDraft] = useState<FileDraft | null>(null);
  const [worktreeSelected, setWorktreeSelected] = useState(false);
  const [historyRequest, setHistoryRequest] = useState<{ path: string; view: "history" | "blame" } | undefined>();
  const [filePicker, setFilePicker] = useState<"history" | "blame" | null>(null);
  // A file chosen from the palette has no local changes to diff, so it is read at a revision
  // instead of from a worktree group: the worktree refresh would otherwise drop the selection.
  const [revisionFile, setRevisionFile] = useState<{ path: string; revision: string } | null>(null);
  const [selectedCommit, setSelectedCommit] = useState<string | null>(null);
  const [commitFile, setCommitFile] = useState<string | null>(null);
  // A stable object: ErrorBoundary compares resetKey by identity, so a new one each render would
  // clear a caught error on every render and retry forever.
  const diffSelection: FileSelection | null = useMemo(
    () =>
      selectedCommit
        ? commitFile
          ? { group: "staged", path: commitFile }
          : null
        : revisionFile
          ? { group: "staged", path: revisionFile.path }
          : selection,
    [selectedCommit, commitFile, revisionFile, selection],
  );
  const closeDiff = () => {
    setDiffMaximized(false);
    setRevisionFile(null);
    if (selectedCommit) setCommitFile(null);
    else setSelection(null);
  };
  // Picking a file in the worktree or a commit in the graph leaves the revision view behind.
  useEffect(() => {
    if (selection || selectedCommit) setRevisionFile(null);
  }, [selection, selectedCommit]);
  // After a resolution the next conflicted file opens, in the order the changes panel lists them.
  const openNextConflict = (path: string) => {
    const shown = [
      ...(workspace.current?.querySelectorAll<HTMLElement>('.changed-file[data-file-group="conflicts"]') ?? []),
    ].map((row) => row.dataset.filePath ?? "");
    const order = [...new Set([...shown, ...(changes?.conflicts.map((file) => file.path) ?? [])])],
      index = order.indexOf(path);
    const next = [...order.slice(index + 1), ...order.slice(0, Math.max(0, index))].find(
      (file) => file && file !== path,
    );
    if (next) setSelection({ group: "conflicts", path: next, anchor: next, paths: [next] });
    else closeDiff();
  };
  const showWorktree = () => {
    setPipelinesOpen(false);
    setWorktreeSelected(true);
    setDiffMaximized(false);
    setSelectedCommit(null);
    setCommitFile(null);
    setRevisionFile(null);
    setSelection(null);
  };
  // Graph rows open the changes panel; in the activity-bar layout it shares its slot with the repository sidebar.
  const revealChanges = () => {
    if (commitPanelInMenu) setCommitPanelOpen(true);
  };
  const diffOpen = diffSelection !== null || fileDraft !== null;
  useEffect(() => {
    if (!diffOpen) setDiffMaximized(false);
  }, [diffOpen]);
  const [mode, setMode] = useLayoutValue("diffMode");
  const [ignoreWhitespace, setIgnoreWhitespace] = useState(() => {
    try {
      return localStorage.getItem("forktail.ignoreWhitespace") === "true";
    } catch {
      return false;
    }
  });
  function changeIgnoreWhitespace(value: boolean) {
    setIgnoreWhitespace(value);
    try {
      localStorage.setItem("forktail.ignoreWhitespace", String(value));
    } catch {
      /* The preference stays valid for this session. */
    }
  }
  const {
    history,
    updatedAt,
    autoFetchMinutes,
    autoPrune,
    backgroundFetchError,
    setBackgroundFetchError,
    lastFetch,
    clock,
    lastAttempt,
    receiveHistory,
    remoteList,
    remoteOf,
    sync,
  } = useRepositoryState({ bare, repositoryPath, refreshRevision, active });
  const host = useRepositoryHost({ path: repositoryPath, revision: remoteList, active });
  const worded = (key: string) => wordingKey(host.wording, key);
  const [changes, setChanges] = useState<WorktreeChanges | null>(null);
  const [sidebarPreference, setSidebarOpen] = useLayoutValue("sidebarOpen");
  const [refTree, setRefTree] = useLayoutValue("refTree");
  const [tagsDescending, setTagsDescending] = useLayoutValue("tagsDescending");
  const [branchSort, setBranchSort] = useLayoutValue("branchSort");
  const repositoryKey = worktreeFamily(gitDir);
  const pinned = usePinnedBranches(repositoryKey);
  const togglePinned = (ref: string) => updatePins((pins) => togglePin(pins, repositoryKey, ref));
  // Numeric collation keeps version tags in release order: v1.9 before v1.10.
  // In menu mode the commit panel and the repository sidebar share the slot next to the rail, one view at a time like VS Code.
  // The group view takes the same slot, like another activity-bar entry.
  const showGroup = groupViewOpen && !(commitPanelInMenu && commitPanelOpen);
  const { setFloatingOpen, sidebarFloats, setSidebarRequested, sidebarOpen } = useSidebarLayout({
    commitPanelInMenu,
    setSidebarOpen,
    sidebarPreference,
    showGroup,
    commitPanelOpen,
  });
  const [pushSetupOpen, setPushSetupOpen] = useState(false);
  const [pullSetupOpen, setPullSetupOpen] = useState(false);
  const operation = useRef(false);
  const [mutating, setMutating] = useState(false);
  function setOperationBusy(value: boolean) {
    setMutating(value);
    onOperationChange?.(repositoryPath, value);
  }
  const { gitAccount, selectGitAccount } = useRepositoryAccount({
    operation,
    repositoryPath,
    onAccountStateChange,
    refreshRevision,
    gitAccounts,
    setOperationBusy,
    onRefresh,
  });
  const [branchRequest, setBranchRequest] = useState<BranchRequest | null>(null);
  const [remoteDialog, setRemoteDialog] = useState<{ remote: RemoteInfo | null } | null>(null);
  const [gitlabDialog, setGitlabDialog] = useState<"fork" | "merge-requests" | null>(null);
  const [removeRemote, setRemoveRemote] = useState<string | null>(null);
  const [upstreamBranch, setUpstreamBranch] = useState<string | null>(null);
  const [comparison, setComparison] = useState<CompareStart | null>(null);
  const [rewordCommit, setRewordCommit] = useState<string | null>(null);
  const [squashCommits, setSquashCommits] = useState<string[] | null>(null);
  const [explainCommits, setExplainCommits] = useState<string[] | null>(null);
  const [pickedBranches, setPickedBranches] = useState<BranchKey[]>([]);
  const [deleteBranches, setDeleteBranches] = useState<BranchKey[] | null>(null);
  useEffect(() => {
    setPickedBranches((picked) =>
      picked.filter((key) => history?.refs.some((ref) => `${ref.kind}:${ref.name}` === key)),
    );
  }, [history]);
  const commitOperation = useCommitOperation({
    repositoryPath,
    refreshRevision,
    bare,
    operation,
    busy: mutating,
    changesShown: selectedCommit === null && (!commitPanelInMenu || commitPanelOpen),
    onBusyChange: setOperationBusy,
    onRefresh,
    onWorktree: showWorktree,
  });
  const undo = useUndo({
    repositoryPath,
    refreshRevision,
    active: active && !overlayOpen,
    bare,
    operation,
    busy: mutating || commitOperation.active,
    onBusyChange: setOperationBusy,
    onRefresh,
  });
  // Like a tag: show the stash's row in the graph. A hidden stash still opens its details, with a note on why the graph can't show it.
  function revealStash(item: { id: string; message: string }) {
    openCommit.current(item.id);
    if (!history?.commits.some((commit) => commit.id === item.id))
      showToast({
        text: visibility.stashes ? t("stash.revealNotShown", { name: item.message }) : t("stash.revealHidden"),
      });
  }
  const commitMessage = useRef("");
  const setCommitMessage = useCallback((summary: string) => {
    commitMessage.current = summary;
  }, []);
  const stash = useStashes({
    commitMessage,
    repositoryPath,
    refreshRevision,
    changes,
    bare,
    showStashes: visibility.stashes,
    onToggleStashes: () => setVisibility((value) => ({ ...value, stashes: !value.stashes })),
    selected: selectedCommit,
    onReveal: revealStash,
    operation,
    busy: mutating || commitOperation.active,
    onBusyChange: setOperationBusy,
    onRefresh,
    onWorktree: showWorktree,
    repositoryKey: repositoryKey,
    now: clock,
  });
  const worktrees = useWorktrees({
    repositoryPath,
    refreshRevision,
    refs: history?.refs ?? [],
    bare,
    operation,
    busy: mutating || commitOperation.active,
    onBusyChange: setOperationBusy,
    onRefresh,
    onOpen: (path, newTab) =>
      newTab || !onOpenRepositoryInPlace ? onOpenRepository?.(path) : onOpenRepositoryInPlace(path),
  });
  const tags = useTags({
    repositoryPath,
    history,
    disabled: mutating,
    operation,
    busy: mutating || commitOperation.active,
    onBusyChange: setOperationBusy,
    onRefresh,
    onReveal: (id) => openCommit.current(id),
    onCheckout: (name) => {
      if (!bare) setBranchRequest({ action: "checkout", kind: "tag", name });
    },
  });
  const {
    heldBranch,
    setHeldBranch,
    checkoutReference,
    blockedCheckout,
    setBlockedCheckout,
    stashAndCheckout,
    resolveHeldBranch,
    resetTo,
    fetchRemotes,
  } = useBranchOperations({
    repositoryPath,
    operation,
    mutating,
    bare,
    commitOperation,
    setOperationBusy,
    showWorktree,
    onRefresh,
    history,
    autoPrune,
    setBackgroundFetchError,
  });
  const { fetchStale } = useAutoFetch({
    active,
    bare,
    autoFetchMinutes,
    operation,
    mutating,
    history,
    lastFetch,
    lastAttempt,
    repositoryPath,
    autoPrune,
    setBackgroundFetchError,
    onRefresh,
    clock,
  });

  const branch =
    history?.refs.find((reference) => reference.current && reference.kind === "local")?.name ??
    (history?.refs.some((reference) => reference.kind === "head")
      ? t("repository.detachedHead")
      : (initialBranch ?? t("repository.noBranch")));
  const total = changes
    ? new Set([...changes.staged, ...changes.unstaged, ...changes.conflicts].map((file) => file.path)).size
    : null;
  useEffect(() => {
    onStatusChange?.(repositoryPath, {
      changes: total ?? 0,
      operation: commitOperation.kind,
      conflicts: commitOperation.conflicts,
    });
  }, [onStatusChange, repositoryPath, total, commitOperation.kind, commitOperation.conflicts]);
  useEffect(() => {
    // Search can select commits outside the loaded page; only a visibility change closes hidden references.
    if (isHiddenGraphSelection(selectedCommit, history?.refs ?? [], visibility)) {
      setSelectedCommit(null);
      setCommitFile(null);
    }
  }, [visibility.tags, visibility.stashes]);
  const repositoryMenu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (event: PointerEvent) => {
      if (repositoryMenu.current && !repositoryMenu.current.contains(event.target as Node))
        repositoryMenu.current.open = false;
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, []);
  const showJump = useEffectEvent((view: RepositoryView) => {
    if (view.kind === "upstream") setUpstreamBranch(view.branch);
    else if (view.kind === "compare") setComparison({ base: view.base, compare: view.compare });
    else {
      onGroupViewChange?.(false);
      setSidebarRequested(true);
      if (commitPanelInMenu) setCommitPanelOpen(false);
      stash.review();
    }
    onJumpHandled?.();
  });
  useEffect(() => {
    if (jump && active) showJump(jump.view);
  }, [jump, active]);
  const closeFloatingSidebar = () => {
    setFloatingOpen(false);
    if (showGroup) onGroupViewChange?.(false);
  };
  useEffect(() => {
    if (!sidebarFloats || !sidebarOpen) return;
    const close = (event: PointerEvent) => {
      const target = event.target as Element;
      // Dialogs and menus opened from the panel belong to it.
      if (
        target.closest?.(
          '.repository-sidebar, .sidebar-toggle, .group-view-toggle, .repository-resizer, dialog, [role="menu"]',
        )
      )
        return;
      closeFloatingSidebar();
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [sidebarFloats, sidebarOpen, showGroup]);
  const toggleSidebar = () => {
    if (showGroup) {
      onGroupViewChange?.(false);
      setSidebarRequested(true);
      return;
    }
    setSidebarRequested(!sidebarOpen);
    if (commitPanelInMenu && !sidebarOpen) setCommitPanelOpen(false);
    requestAnimationFrame(() => workspace.current?.querySelector<HTMLButtonElement>(".sidebar-toggle")?.focus());
  };
  const focusGraph = () => {
    if (overlayOpen) {
      setPipelinesOpen(false);
      setWorkflowsOpen(false);
      return;
    }
    closeDiff();
    requestAnimationFrame(() =>
      (
        workspace.current?.querySelector<HTMLButtonElement>('.commit-select[aria-pressed="true"]') ??
        workspace.current?.querySelector<HTMLElement>(".graph-scroll")
      )?.focus({ preventScroll: true }),
    );
  };
  const openCommit = useRef((_id: string) => {});
  openCommit.current = (id) => {
    setWorktreeSelected(false);
    setSelectedCommit(id);
    setCommitFile(null);
    focusGraph();
  };
  // The palette is the only search: it looks through the whole history and can hand the query to the graph filter.
  const [graphFilter, setGraphFilter] = useState<{ query: string; advanced: boolean; id: number } | null>(null);
  const searchCommits = useCallback(
    async (query: string) =>
      (await historyApi.searchCommits({ path: repositoryPath, query, filters: null })).map((commit): Command => ({
        id: `commit:${commit.id}`,
        kind: "commit",
        label: commit.subject || t("commit.noMessage"),
        detail: commit.id.slice(0, 7),
        search: commit.id,
        run: () => openCommit.current(commit.id),
      })),
    [repositoryPath, t],
  );
  useWorkspaceKeys({
    workspace,
    active,
    overlayOpen,
    fileDraft,
    closeDiff,
    diffMaximized,
    diffSelection,
    setDiffMaximized,
    selectedCommit,
    setSelectedCommit,
    setCommitFile,
    setSelection,
    selection,
    commitFile,
  });
  const click = (selector: string) => () => workspace.current?.querySelector<HTMLButtonElement>(selector)?.click();
  const go = t("menu.goTo"),
    changesGroup = t("changes.title"),
    branchGroup = t("graph.ref.branch"),
    stashGroup = t("stash.title"),
    viewGroup = t("menu.view"),
    appGroup = t("common.repository");
  const laneOf = (name: string) => `var(--lane-${branchColorIndex(name)})`;
  const currentBranch = history?.refs.find((ref) => ref.kind === "local" && ref.current)?.name ?? null;
  const mergeSources = (history?.refs ?? [])
    .filter((ref) => (ref.kind === "local" && !ref.current) || (ref.kind === "remote" && !ref.name.endsWith("/HEAD")))
    .map((ref) => ({
      ref: `refs/${ref.kind === "local" ? "heads" : "remotes"}/${ref.name}`,
      name: ref.name,
      remote: ref.kind === "remote",
    }));
  const mergeDisabled = commitOperation.disabled || !currentBranch || !mergeSources.length;
  const filesDisabled = commitOperation.disabled || !changes || !!changes.conflicts.length;
  const filesDisabledReason = t(
    bare
      ? "files.disabled.bareRepository"
      : fileDraft
        ? "files.disabled.editorOpen"
        : !changes
          ? "files.disabled.waitForRefresh"
          : "files.disabled.operationsOrConflicts",
  );
  function openFileAction(action: FileRequest["action"], path = selection?.path ?? "") {
    if (operation.current || filesDisabled) return;
    setFileRequest({ action, path: action === "create" ? path.slice(0, path.lastIndexOf("/") + 1) : path });
  }
  const openMerge = (source: string | null) =>
    commitOperation.openMerge(
      mergeSources,
      source,
      history?.refs.find((ref) => ref.kind === "head")?.target ?? null,
      currentBranch,
      (total ?? 0) > 0,
    );
  const compareBranches = (kind: "local" | "remote" | null, name: string | null) => {
    const base = currentBranch ? pinRef("local", currentBranch) : "HEAD";
    const chosen = kind && name ? pinRef(kind, name) : base;
    setComparison({ base, compare: chosen === base ? defaultCompare(history?.refs ?? [], base) : chosen });
  };
  const createRequest = (kind: "local" | "remote", name: string | null) => {
    const remote = kind === "remote" && name ? remoteOf(name) : undefined;
    onCreateRequest?.({
      remote,
      source: remote && name ? name.slice(remote.length + 1) : (name ?? undefined),
      local: kind === "local" && !!name,
      push: kind === "local" && name && name === currentBranch ? click(".push-options") : undefined,
    });
  };
  const showRequests = () => {
    const next = requestsButton(host);
    if (next === "dialog") setGitlabDialog("merge-requests");
    else if (next === "page") onShowRequests?.();
    else if (next === "noRemote") showToast({ text: t(worded("mergeRequests.compose.noRemote")) });
    else
      showToast({
        text: t(worded("mergeRequests.connectHint")),
        action: { label: worded("mergeRequests.compose.connect"), run: () => onConnectHost?.(host.wording) },
      });
  };
  const {
    branchTargets,
    canDelete,
    mergeItems,
    showMergeMenu,
    branchDrag,
    deleteRemote,
    showReferenceViewMenu,
    branchMenuItems,
    showBranchMenu,
  } = useBranchMenus({
    pickedBranches,
    mutating,
    bare,
    currentBranch,
    history,
    mergeDisabled,
    mergeSources,
    branch,
    commitOperation,
    repositoryPath,
    remoteList,
    setRemoteDialog,
    setRemoveRemote,
    operation,
    setOperationBusy,
    onRefresh,
    fetchRemotes,
    setGitlabDialog,
    refTree,
    setRefTree,
    branchSort,
    setBranchSort,
    pinned,
    togglePinned,
    remoteOf,
    checkoutReference,
    worktrees,
    setUpstreamBranch,
    setBranchRequest,
    setDeleteBranches,
    onCompare: compareBranches,
    createRequestLabel: t(worded("mergeRequests.compose.menu")),
    onCreateRequest: onCreateRequest && ((kind, name) => createRequest(kind, name)),
  });
  const openExternally = (open: () => Promise<unknown>) =>
    void open().catch((cause) => showToast({ text: String(cause), error: true }));
  const buildCommands = (): Command[] => [
    ...(onCreateRequest && !bare
      ? [
          {
            id: "create-merge-request",
            label: t(worded("mergeRequests.compose.menu")),
            group: branchGroup,
            icon: "git-pull-request" as const,
            disabled: !remoteList.length,
            run: () => createRequest("local", currentBranch),
          },
        ]
      : []),
    {
      id: "compare-branches",
      label: t("compare.command"),
      group: branchGroup,
      icon: "git-fork",
      disabled: !history?.refs.some(({ kind }) => kind === "local" || kind === "remote"),
      run: () => compareBranches(null, null),
    },
    { id: "pipelines", label: t("pipelines.title"), group: go, icon: "workflow", run: showPipelines },
    { id: "workflows", label: t("workflows.title"), group: go, icon: "zap", disabled: bare, run: showWorkflows },
    { id: "security", label: t("security.title"), group: go, icon: "shield-check", disabled: bare, run: showSecurity },
    ...workflowList.map((wf): Command => ({
      id: `workflow:${wf.id}`,
      label: t("workflows.runNamed", { name: wf.name }),
      group: t("workflows.title"),
      icon: "zap",
      disabled: bare,
      run: () => openWorkflowRun(wf.id),
    })),
    {
      id: "graph",
      label: t("graph.commitGraph"),
      group: go,
      icon: "git-fork",
      shortcut: [modifierKey, "1"],
      run: focusGraph,
    },
    {
      id: "worktree",
      label: t("common.workingDirectory"),
      group: go,
      icon: "square-pen",
      shortcut: [modifierKey, "2"],
      run: showWorktree,
    },
    ...undo.commands.map((command) => ({ ...command, group: branchGroup })),
    {
      id: "fetch",
      label: t("pull.mode.fetchAll"),
      disabled: mutating,
      group: branchGroup,
      icon: "refresh-cw",
      run: () => void fetchRemotes(null),
    },
    {
      id: "pull",
      label: t("pull.title"),
      disabled: mutating || bare,
      group: branchGroup,
      icon: "arrow-down-to-line",
      detail: sync?.behind ? t("repository.behindCount", { count: sync.behind }) : undefined,
      run: click(".pull-trigger"),
    },
    {
      id: "push",
      label: t("push.title"),
      disabled: mutating || bare,
      group: branchGroup,
      icon: "arrow-up-from-line",
      detail: sync?.ahead ? t("repository.aheadCount", { count: sync.ahead }) : undefined,
      run: click(".push-trigger"),
    },
    {
      id: "branch",
      label: t("branch.create"),
      group: branchGroup,
      icon: "git-branch",
      disabled: mutating || bare,
      run: () =>
        setBranchRequest({
          action: "create",
          kind: selectedCommit ? "commit" : "head",
          name: selectedCommit ?? "HEAD",
        }),
    },
    {
      id: "create-worktree",
      label: t("worktrees.create.titleEllipsis"),
      group: branchGroup,
      icon: "folder-git-2",
      disabled: worktrees.disabled,
      run: () =>
        worktrees.create(
          selectedCommit && history?.commits.some((commit) => commit.id === selectedCommit)
            ? { kind: "commit", name: selectedCommit }
            : null,
        ),
    },
    {
      id: "delete-branches",
      label: t("sidebar.deleteSelectedBranches"),
      group: branchGroup,
      icon: "trash-2",
      danger: true,
      detail: pickedBranches.length ? String(pickedBranches.length) : undefined,
      disabled: !pickedBranches.length || !canDelete(pickedBranches),
      run: () => setDeleteBranches(pickedBranches),
    },
    {
      id: "merge",
      label: t("merge.branchIntoMenu", { branch }),
      group: branchGroup,
      icon: "git-merge",
      disabled: mergeDisabled,
      run: () => openMerge(null),
    },
    {
      id: "discard-all",
      label: t("changes.discardAll"),
      group: changesGroup,
      icon: "trash-2",
      danger: true,
      disabled: commitOperation.disabled || !!changes?.conflicts.length || !total,
      run: () => {
        showWorktree();
        if (commitPanelInMenu) setCommitPanelOpen(true);
        requestAnimationFrame(click(".discard-all-trigger"));
      },
    },
    {
      id: "stash",
      disabled: !stash.canCreate,
      label: t("stash.saveAll"),
      group: stashGroup,
      icon: "archive",
      run: () => stash.create(null),
    },
    {
      id: "pop",
      disabled: !stash.canPop,
      label: t("stash.popLatest"),
      group: stashGroup,
      icon: "archive-restore",
      run: stash.popLatest,
    },
    {
      id: "apply-stash",
      disabled: !stash.canPop,
      label: t("stash.applyLatest"),
      group: stashGroup,
      icon: "archive-restore",
      run: stash.applyLatest,
    },
    ...(
      [
        ["stage", "Stage", "stage-action"],
        ["unstage", "Unstage", "unstage-action"],
      ] as const
    ).map(([id, label, selector]): Command => ({
      id,
      label: t(label),
      group: changesGroup,
      icon: id === "stage" ? "arrow-down-to-line" : "arrow-up-from-line",
      disabled:
        commitOperation.disabled ||
        !!selectedCommit ||
        !!changes?.conflicts.length ||
        !(id === "stage" ? changes?.unstaged.length : changes?.staged.length),
      run: click(`.group-stage-action.${selector}`),
    })),
    ...(
      [
        ["cherry-pick", "cherryPick.title"],
        ["revert", "revert.commit"],
      ] as const
    ).map(([kind, label]): Command => ({
      id: kind,
      label: t(label),
      group: branchGroup,
      icon: kind === "revert" ? "undo-2" : "git-commit-horizontal",
      disabled:
        commitOperation.disabled || !currentBranch || !history?.commits.some((commit) => commit.id === selectedCommit),
      run: () => {
        const commit = history?.commits.find((item) => item.id === selectedCommit);
        if (commit)
          commitOperation.open(
            kind,
            [commit],
            history?.refs.find((ref) => ref.kind === "head")?.target ?? null,
            currentBranch,
          );
      },
    })),
    {
      id: "explain-commit",
      label: t("graph.menu.explainCommit"),
      group: branchGroup,
      icon: "sparkles",
      disabled: !selectedCommit,
      run: () => {
        if (selectedCommit) setExplainCommits([selectedCommit]);
      },
    },
    {
      id: "reword",
      label: t("reword.title"),
      group: branchGroup,
      icon: "square-pen",
      disabled:
        commitOperation.disabled || !currentBranch || !history?.commits.some((commit) => commit.id === selectedCommit),
      run: () => {
        if (selectedCommit) setRewordCommit(selectedCommit);
      },
    },
    {
      id: "squash",
      label: t("graph.menu.squashIntoParent"),
      group: branchGroup,
      icon: "git-merge",
      disabled:
        commitOperation.disabled ||
        !currentBranch ||
        !history?.commits.some((commit) => commit.id === selectedCommit && commit.parents.length === 1),
      run: () => {
        if (selectedCommit) setSquashCommits([selectedCommit]);
      },
    },
    {
      id: "drop",
      label: t("graph.menu.dropCommit"),
      group: branchGroup,
      icon: "trash-2",
      danger: true,
      disabled:
        commitOperation.disabled ||
        !currentBranch ||
        !history?.commits.some((commit) => commit.id === selectedCommit && commit.parents.length === 1),
      run: () => {
        const commit = history?.commits.find((item) => item.id === selectedCommit);
        if (commit)
          void commitOperation.openRebase(
            commit.parents[0],
            true,
            history?.refs.find((ref) => ref.kind === "head")?.target ?? null,
            currentBranch,
            [commit.id],
          );
      },
    },
    {
      id: "rebase",
      label: t("rebase.start"),
      group: branchGroup,
      icon: "git-branch",
      disabled: commitOperation.disabled || !currentBranch || !selectedCommit,
      run: () => {
        if (selectedCommit)
          void commitOperation.openRebase(
            selectedCommit,
            false,
            history?.refs.find((ref) => ref.kind === "head")?.target ?? null,
            currentBranch,
          );
      },
    },
    {
      id: "refresh",
      label: t("graph.refresh"),
      group: viewGroup,
      icon: "refresh-cw",
      disabled: mutating,
      run: onRefresh,
    },
    {
      id: "rename-branch",
      label: t("branch.rename"),
      group: branchGroup,
      icon: "square-pen",
      disabled: commitOperation.disabled || !currentBranch,
      run: () => {
        if (currentBranch) setBranchRequest({ action: "rename", kind: "local", name: currentBranch });
      },
    },
    ...(
      [
        ["checkout-commit", "repository.checkoutCommit", "checkout", "git-branch"],
        ["reset-commit", "reset.toCommit", "reset", "undo-2"],
      ] as const
    ).map(([id, label, action, icon]): Command => ({
      id,
      label: t(label),
      group: branchGroup,
      icon,
      disabled: commitOperation.disabled || !selectedCommit,
      run: () => {
        if (selectedCommit) setBranchRequest({ action, kind: "commit", name: selectedCommit });
      },
    })),
    {
      id: "tag-commit",
      label: t("tag.create"),
      group: branchGroup,
      icon: "tag",
      disabled: mutating || !selectedCommit,
      run: () => {
        if (selectedCommit) tags.create(selectedCommit);
      },
    },
    ...tags.commands.map((command) => ({ ...command, group: branchGroup })),
    ...(
      [
        ["history", "fileHistory.titleAlt"],
        ["blame", "diff.fileBlame"],
      ] as const
    ).map(([view, label]): Command => ({
      id: `file:${view}`,
      label: t(label),
      group: changesGroup,
      icon: "file",
      run: () => {
        if (diffSelection) setHistoryRequest({ path: diffSelection.path, view });
        else setFilePicker(view);
      },
    })),
    { id: "close-diff", label: t("diff.close"), group: viewGroup, icon: "x", disabled: !diffOpen, run: closeDiff },
    {
      id: "maximize-diff",
      label: t(diffMaximized ? "diff.restore" : "diff.maximize"),
      group: viewGroup,
      icon: diffMaximized ? "minimize-2" : "maximize-2",
      disabled: !diffOpen,
      run: () => setDiffMaximized((value) => !value),
    },
    {
      id: "activity",
      label: t(terminalOpen && toolView === "activity" ? "activity.hide" : "activity.show"),
      group: viewGroup,
      icon: "list-filter",
      run: () => {
        if (terminalOpen && toolView === "activity") setTerminalOpen(false);
        else showToolView("activity");
      },
    },
    ...toolCommands.map((command) => ({
      group: t("repository.tools"),
      ...command,
      run: () => {
        setTerminalOpen(true);
        command.run();
      },
    })),
    {
      id: "terminal",
      label: t(terminalOpen && toolView === "terminal" ? "terminal.hide" : "terminal.show"),
      group: viewGroup,
      icon: "terminal",
      shortcut: ["Ctrl", "`"],
      run: toggleTerminal,
    },
    {
      id: "sidebar",
      label: sidebarOpen ? t("layout.hideRepositoryPanel") : t("layout.showRepositoryPanel"),
      group: viewGroup,
      icon: "folders",
      run: toggleSidebar,
    },
    {
      id: "tags",
      label: visibility.tags ? t("sidebar.hideAllTags") : t("graph.showAllTags"),
      group: viewGroup,
      icon: visibility.tags ? "eye-off" : "eye",
      run: () => setVisibility((value) => ({ ...value, tags: !value.tags })),
    },
    {
      id: "stashes",
      label: visibility.stashes ? t("sidebar.hideAllStashes") : t("graph.showAllStashes"),
      group: viewGroup,
      icon: visibility.stashes ? "eye-off" : "eye",
      run: () => setVisibility((value) => ({ ...value, stashes: !value.stashes })),
    },
    {
      id: "open",
      label: t("repository.openTitle"),
      group: appGroup,
      icon: "folder-open",
      disabled: mutating,
      run: onOpen,
    },
    {
      id: "open-in-terminal",
      label: t("repository.openInTerminal"),
      group: appGroup,
      icon: "terminal",
      search: t("repository.openInTerminalKeywords"),
      run: () => openExternally(() => openInExternalTerminal(repositoryPath)),
    },
    {
      id: "open-in-editor",
      label: t("repository.openInEditor"),
      group: appGroup,
      icon: "square-arrow-out-up-right",
      search: t("repository.openInEditorKeywords"),
      run: () => openExternally(() => openInExternalEditor(repositoryPath)),
    },
    ...(
      [
        ["create", "fileEditor.createFile", "plus"],
        ["edit", "fileEditor.editFile", "square-pen"],
        ["delete", "file.delete", "trash-2"],
      ] as const
    ).map(([action, label, icon]): Command => ({
      id: `file-${action}`,
      label: t(label),
      group: changesGroup,
      icon,
      danger: action === "delete",
      disabled: filesDisabled,
      disabledReason: filesDisabled ? filesDisabledReason : undefined,
      run: () => openFileAction(action),
    })),
    ...(
      [
        ["editor", "file.openInExternalEditor"],
        ["default", "file.openWithDefaultApp"],
      ] as const
    ).map(([target, label]): Command => ({
      id: `file-open-${target}`,
      label: t(label),
      group: changesGroup,
      icon: "square-arrow-out-up-right",
      disabled: !diffSelection,
      disabledReason: diffSelection ? undefined : t("file.openNeedsSelection"),
      run: () => {
        if (diffSelection)
          openExternally(() =>
            target === "editor"
              ? openInExternalEditor(repositoryPath, [diffSelection.path])
              : openWithDefaultApp(repositoryPath, [diffSelection.path]),
          );
      },
    })),
    ...paletteCommands.map((command) => ({ group: appGroup, ...command })),
    { id: "settings", label: t("settings.title"), group: appGroup, icon: "settings-2", run: () => onSettings?.() },
    {
      id: "help",
      label: t("shortcuts.title"),
      group: appGroup,
      icon: "keyboard",
      shortcut: ["?"],
      run: click(".keyboard-help-trigger"),
    },
    ...(history?.refs ?? [])
      .filter((ref) => ["local", "remote", "tag"].includes(ref.kind) && !ref.current && !ref.name.endsWith("/HEAD"))
      .map((ref): Command => ({
        id: `checkout:${ref.kind}:${ref.name}`,
        kind: "branch",
        label: ref.name,
        detail:
          ref.kind === "tag"
            ? t("tag.lower")
            : ref.kind === "remote"
              ? t("common.remoteLower")
              : t("branch.checkoutLower"),
        icon: ref.kind === "tag" ? "tag" : undefined,
        color: ref.kind === "tag" ? undefined : laneOf(ref.kind === "remote" ? remoteBranchName(ref.name) : ref.name),
        disabled: mutating || bare,
        run: () => setBranchRequest({ action: "checkout", kind: ref.kind, name: ref.name }),
      })),
    ...mergeSources.map((source): Command => ({
      id: `merge:${source.ref}`,
      kind: "branch",
      label: t("merge.sourceIntoBranch", { source: source.name, branch }),
      detail: "merge",
      icon: "git-merge",
      color: laneOf(source.remote ? remoteBranchName(source.name) : source.name),
      disabled: mergeDisabled,
      run: () => openMerge(source.ref),
    })),
    ...(history?.commits ?? []).map((commit): Command => ({
      id: `commit:${commit.id}`,
      kind: "commit",
      label: commit.subject || t("commit.noMessage"),
      detail: commit.id.slice(0, 7),
      search: commit.id,
      run: () => openCommit.current(commit.id),
    })),
  ];
  const [slots, setSlots] = useState<{ branch: HTMLElement | null; toolbar: HTMLElement | null }>({
    branch: null,
    toolbar: null,
  });
  // The active workspace moves its branch switch into its tab and its actions into the window header.
  useEffect(() => {
    if (active)
      setSlots({
        branch: document.getElementById("workspace-branch-slot"),
        toolbar: headerToolbar ? document.getElementById("workspace-toolbar-slot") : null,
      });
  }, [active, headerToolbar]);
  const branchSwitch = (
    <button
      className="branch-switch"
      hidden={!!slots.branch && !active}
      style={{ "--lane": laneOf(branch) } as CSSProperties}
      aria-label={t("repository.currentBranch", { name: branch })}
      title={t("repository.currentBranch", { name: branch })}
      disabled={mutating || bare || !history?.refs.length}
      onClick={() => {
        const ref =
          history?.refs.find((r) => r.kind === "local" && r.current) ??
          history?.refs.find((r) => ["local", "tag", "remote"].includes(r.kind));
        if (ref) setBranchRequest({ action: "checkout", kind: ref.kind, name: ref.name });
      }}
    >
      <Icon name="git-branch" size={14} />
      <span>{branch}</span>
      <Icon name="chevron-down" size={12} />
    </button>
  );
  const syncState = !sync
    ? " sync-none"
    : sync.ahead && sync.behind
      ? " sync-diverged"
      : sync.ahead
        ? " sync-ahead"
        : sync.behind
          ? " sync-behind"
          : " sync-even";
  const syncTitle = sync
    ? `${t("push.commitsToPush", { count: sync.ahead })} · ${t("pull.commitsToPull", { count: sync.behind })}`
    : t("repository.noUpstream");
  const toolbar = (
    <div
      hidden={!!slots.toolbar && !active}
      className="git-actions-toolbar"
      aria-label={t("repository.actions")}
      data-tauri-drag-region
    >
      {!slots.branch && branchSwitch}
      <button
        type="button"
        className="palette-trigger"
        onClick={() => window.dispatchEvent(new CustomEvent(paletteEvent))}
        title={t("repository.searchPlaceholder")}
      >
        <Icon name="search" size={14} />
        <span>{t("repository.searchPlaceholder")}</span>
        <kbd>{modifierKey === "⌘" ? "⌘P" : "Ctrl P"}</kbd>
      </button>
      <div className="git-actions">
        {undo.toolbar}
        <div className={`sync-group${syncState}`} title={pushSetupOpen || pullSetupOpen ? undefined : syncTitle}>
          <PullButton
            count={sync?.behind}
            repositoryPath={repositoryPath}
            refreshRevision={refreshRevision}
            operation={operation}
            busy={mutating}
            onBusyChange={setOperationBusy}
            onRefresh={onRefresh}
            onConflicts={showWorktree}
            onFetch={() => fetchRemotes(null)}
            setupOpen={pullSetupOpen}
            onSetupChange={setPullSetupOpen}
          />
          <PushButton
            count={sync?.ahead}
            published={sync?.published}
            repositoryPath={repositoryPath}
            refreshRevision={refreshRevision}
            onRefresh={onRefresh}
            onConflicts={showWorktree}
            onPushed={onPushed}
            setupOpen={pushSetupOpen}
            onSetupChange={setPushSetupOpen}
            operation={operation}
            busy={mutating}
            onBusyChange={setOperationBusy}
          />
        </div>
        {stash.toolbar}
        {!bare && (workflowList.some((wf) => wf.favorite) || activeWorkflowRun?.status === "pausedConflict") && (
          <WorkflowQuickMenu
            quickRunMenu={quickRunMenu}
            activeWorkflowRun={activeWorkflowRun}
            showWorkflows={showWorkflows}
            workflowList={workflowList}
            openWorkflowRun={openWorkflowRun}
          />
        )}
        <GitAccountSelector
          accounts={gitAccounts}
          current={gitAccount}
          disabled={mutating || commitOperation.active}
          onSelect={(id) => void selectGitAccount(id)}
          onSettings={() => onSettings?.("accounts")}
        />
        <RepositoryMenu
          repositoryMenu={repositoryMenu}
          mutating={mutating}
          bare={bare}
          setBranchRequest={setBranchRequest}
          selectedCommit={selectedCommit}
          onOpen={onOpen}
          onFetch={() => void fetchRemotes(null)}
          mergeDisabled={mergeDisabled}
          openMerge={openMerge}
          toggleTerminal={toggleTerminal}
          terminalOpen={terminalOpen}
          toolView={toolView}
          showToolView={showToolView}
          openExternally={openExternally}
          repositoryPath={repositoryPath}
          repositoryName={repositoryName}
          gitDir={gitDir}
        />
      </div>
    </div>
  );
  const appUpdate = useAppUpdate();
  const { railOrder, railDragged, railProps, startRailDrag, moveRailDrag, endRailDrag, cancelRailDrag, railKeyDown } =
    useRailDrag();
  return (
    <div
      className={`workspace-root${diffOpen && !overlayOpen ? " diff-open" : ""}${diffOpen && diffMaximized && !overlayOpen ? " diff-fullscreen" : ""}`}
      ref={workspace}
    >
      {slots.branch ? createPortal(branchSwitch, slots.branch) : null}
      {slots.toolbar ? createPortal(toolbar, slots.toolbar) : toolbar}
      {commitOperation.progress}
      <div
        className={`repository-content ${pipelinesOpen ? "pipelines-open " : ""}${workflowsOpen ? "workflows-open " : ""}${securityOpen ? "security-open " : ""}${sidebarOpen ? "sidebar-open" : "sidebar-collapsed"}${commitPanelInMenu ? " commit-in-menu" : ""}${commitPanelInMenu && commitPanelOpen ? " commit-open" : ""}`}
        style={{ "--repository-size": `${repositorySize}%`, "--details-size": `${detailsSize}%` } as CSSProperties}
      >
        <NavigationRail
          railDragged={railDragged}
          leavePipelines={leavePipelines}
          startRailDrag={startRailDrag}
          moveRailDrag={moveRailDrag}
          endRailDrag={endRailDrag}
          cancelRailDrag={cancelRailDrag}
          railKeyDown={railKeyDown}
          railOrder={railOrder}
          railProps={railProps}
          toggleSidebar={toggleSidebar}
          sidebarOpen={sidebarOpen}
          showGroup={showGroup}
          overlayOpen={overlayOpen}
          sidebarId={sidebarId}
          onGroupViewChange={onGroupViewChange}
          setSidebarRequested={setSidebarRequested}
          commitPanelInMenu={commitPanelInMenu}
          setCommitPanelOpen={setCommitPanelOpen}
          commitPanelOpen={commitPanelOpen}
          bare={bare}
          requestsLabel={t(worded("mergeRequests.title"))}
          onRequests={showRequests}
          pipelinesOpen={pipelinesOpen}
          showPipelines={showPipelines}
          hasFailedPipelineAlert={hasFailedPipelineAlert}
          hasPassedPipelineAlert={hasPassedPipelineAlert}
          hasWatchedPipeline={hasWatchedPipeline}
          workflowsOpen={workflowsOpen}
          showWorkflows={showWorkflows}
          activeWorkflowRun={activeWorkflowRun}
          securityOpen={securityOpen}
          showSecurity={showSecurity}
          terminalTrigger={terminalTrigger}
          toggleTerminal={toggleTerminal}
          terminalOpen={terminalOpen}
          toolView={toolView}
          onSettings={onSettings}
          appUpdate={appUpdate}
        />
        {pipelinesOpen && (
          <Suspense fallback={<div role="status">{t("common.loading")}</div>}>
            <GitLabPipelines
              repositoryPath={repositoryPath}
              branch={history ? currentBranch : initialBranch}
              refs={history?.refs ?? []}
              visible={pipelinesOpen && active}
              refreshRevision={refreshRevision}
              jumpTarget={pipelineJump}
              onJumpHandled={onPipelineJumpHandled}
              onSettings={() => onSettings?.("gitlab")}
              onClose={closePipelines}
            />
          </Suspense>
        )}
        {(workflowsOpen || activeWorkflowRun?.status === "running") && (
          <Suspense fallback={<div role="status">{t("common.loading")}</div>}>
            <WorkflowsPanel
              repositoryPath={repositoryPath}
              repositoryName={repositoryName}
              branch={history ? currentBranch : initialBranch}
              refs={history?.refs ?? []}
              visible={workflowsOpen && active}
              launchWorkflowId={launchWorkflowId}
              onLaunchHandled={() => setLaunchWorkflowId(null)}
              onRefresh={onRefresh}
              onOpenConflicts={() => {
                setWorkflowsOpen(false);
                showWorktree();
                revealChanges();
                onRefresh();
              }}
              onWorkflowsChange={setWorkflowList}
              onRunStateChange={setActiveWorkflowRun}
              onClose={closeWorkflows}
            />
          </Suspense>
        )}
        {(securityOpen || securityScanning) && (
          <Suspense fallback={<div role="status">{t("common.loading")}</div>}>
            <SecurityPanel
              repositoryPath={repositoryPath}
              repositoryName={repositoryName}
              visible={securityOpen && active}
              onScanningChange={setSecurityScanning}
              onClose={closeSecurity}
            />
          </Suspense>
        )}
        <RepositorySidebar
          sidebarId={sidebarId}
          overlayOpen={overlayOpen}
          sidebarOpen={sidebarOpen}
          sidebarFloats={sidebarFloats}
          closeFloatingSidebar={closeFloatingSidebar}
          workspace={workspace}
          showGroup={showGroup}
          groupView={groupView}
          toggleSidebar={toggleSidebar}
          bare={bare}
          requestsLabel={t(worded("mergeRequests.title"))}
          onRequests={showRequests}
          history={history}
          visibility={visibility}
          showBranchMenu={showBranchMenu}
          pickedBranches={pickedBranches}
          branchDrag={branchDrag}
          mergeDisabled={mergeDisabled}
          mutating={mutating}
          setPickedBranches={setPickedBranches}
          setBranchRequest={setBranchRequest}
          setWorktreeSelected={setWorktreeSelected}
          setSelectedCommit={setSelectedCommit}
          setCommitFile={setCommitFile}
          checkoutReference={checkoutReference}
          branchTargets={branchTargets}
          canDelete={canDelete}
          setDeleteBranches={setDeleteBranches}
          setVisibility={setVisibility}
          showReferenceViewMenu={showReferenceViewMenu}
          setRemoteDialog={setRemoteDialog}
          refTree={refTree}
          remoteList={remoteList}
          fetchRemotes={fetchRemotes}
          initialBranch={initialBranch}
          stash={stash}
          worktrees={worktrees}
          tags={tags}
          tagsDescending={tagsDescending}
          setTagsDescending={setTagsDescending}
          selectedCommit={selectedCommit}
          branchSort={branchSort}
          setBranchSort={setBranchSort}
          pinned={pinned}
          togglePinned={togglePinned}
          clock={clock}
        />
        <ResizeHandle
          className="repository-resizer"
          label={t("layout.repositoryPanelWidth")}
          orientation="vertical"
          {...(commitPanelInMenu
            ? { value: detailsSize, min: 20, max: 45, onChange: setDetailsSize }
            : { value: repositorySize, min: 12, max: 30, onChange: setRepositorySize })}
        />
        <div className="workspace-center">
          <div className="workspace-history">
            <ErrorBoundary>
              <HistoryGraph
                branchMenuItems={branchMenuItems}
                onStashAction={stash.actOn}
                stashDisabled={stash.stashDisabled}
                onCheckoutRef={(reference) => void checkoutReference(reference)}
                onMerge={(reference, x, y) => showMergeMenu(reference.kind, reference.name, x, y)}
                mergeItems={(reference) => mergeItems(reference.kind, reference.name)}
                mergeDisabled={mergeDisabled}
                active={active && !overlayOpen}
                onOpenSearch={closeDiff}
                onSettings={() => onSettings?.("graph")}
                onCherryPick={(commits) =>
                  commitOperation.open(
                    "cherry-pick",
                    commits,
                    history?.refs.find((ref) => ref.kind === "head")?.target ?? null,
                    history?.refs.find((ref) => ref.kind === "local" && ref.current)?.name ?? null,
                  )
                }
                onRevert={(commit) =>
                  commitOperation.open(
                    "revert",
                    [commit],
                    history?.refs.find((ref) => ref.kind === "head")?.target ?? null,
                    history?.refs.find((ref) => ref.kind === "local" && ref.current)?.name ?? null,
                  )
                }
                onReword={setRewordCommit}
                onSquash={setSquashCommits}
                onExplain={setExplainCommits}
                onDrop={(ids, onto) =>
                  void commitOperation.openRebase(
                    onto,
                    true,
                    history?.refs.find((ref) => ref.kind === "head")?.target ?? null,
                    history?.refs.find((ref) => ref.kind === "local" && ref.current)?.name ?? null,
                    ids,
                  )
                }
                onRebase={(onto, interactive) =>
                  void commitOperation.openRebase(
                    onto,
                    interactive,
                    history?.refs.find((ref) => ref.kind === "head")?.target ?? null,
                    history?.refs.find((ref) => ref.kind === "local" && ref.current)?.name ?? null,
                  )
                }
                commitOperationDisabled={
                  commitOperation.disabled || !history?.refs.some((ref) => ref.kind === "local" && ref.current)
                }
                onCreateBranch={(id) => {
                  if (!operation.current && !bare) setBranchRequest({ action: "create", kind: "commit", name: id });
                }}
                branchDisabled={commitOperation.disabled}
                visibility={visibility}
                onVisibilityChange={setVisibility}
                repositoryPath={repositoryPath}
                refreshRevision={refreshRevision}
                onRefresh={onRefresh}
                onHistory={receiveHistory}
                compact={compactGraph}
                onCheckoutCommit={(id) => setBranchRequest({ action: "checkout", kind: "commit", name: id })}
                onTag={tags.create}
                onTagMenu={tags.showMenu}
                onReset={(id, mode) => {
                  if (mode === "hard") setBranchRequest({ action: "reset", kind: "commit", name: id, mode });
                  else void resetTo(id, mode);
                }}
                selected={selectedCommit}
                worktreeSelected={worktreeSelected}
                onSelect={(id) => {
                  setPipelinesOpen(false);
                  setWorktreeSelected(false);
                  setSelectedCommit(id);
                  setCommitFile(null);
                  revealChanges();
                  if (sidebarFloats) closeFloatingSidebar();
                }}
                onWorktree={() => {
                  showWorktree();
                  revealChanges();
                }}
                filterRequest={graphFilter}
                worktrees={worktrees.wips}
                onOpenWorktree={(path) => onOpenRepository?.(path)}
                onCreateWorktree={worktrees.disabled ? undefined : worktrees.create}
              />
            </ErrorBoundary>
          </div>
          {fileDraft && (
            <FileEditor
              wordWrap={editorPreferences.wordWrap}
              draft={fileDraft}
              repositoryPath={repositoryPath}
              active={active && !overlayOpen}
              operation={operation}
              onBusyChange={setOperationBusy}
              onClose={() => {
                setFileDraft(null);
                closeDiff();
              }}
              onSaved={() => {
                const path = fileDraft.path;
                setFileDraft(null);
                setSelectedCommit(null);
                setSelection({ path, group: "unstaged" });
                onRefresh();
              }}
            />
          )}
          {!fileDraft && diffSelection && (
            <ErrorBoundary resetKey={diffSelection}>
              <DiffPanel
                head={history?.refs.find((ref) => ref.kind === "head")?.target ?? null}
                ignoreWhitespace={ignoreWhitespace}
                onIgnoreWhitespaceChange={changeIgnoreWhitespace}
                onHistoryRequestHandled={() => setHistoryRequest(undefined)}
                historyRequest={historyRequest}
                onSelectCommit={(id) => {
                  setDiffMaximized(false);
                  setWorktreeSelected(false);
                  setSelectedCommit(id);
                  setCommitFile(null);
                  requestAnimationFrame(() => workspace.current?.querySelector<HTMLElement>(".graph-scroll")?.focus());
                }}
                active={active && !overlayOpen}
                operation={operation}
                externalBusy={mutating}
                onBusyChange={setOperationBusy}
                onRefresh={onRefresh}
                maximized={diffMaximized}
                onToggleMaximize={() => setDiffMaximized((value) => !value)}
                repositoryPath={repositoryPath}
                selection={diffSelection}
                commitId={selectedCommit ?? revisionFile?.revision}
                refreshRevision={refreshRevision}
                mode={mode}
                onModeChange={setMode}
                onClose={closeDiff}
                onConflictResolved={openNextConflict}
                diffEnabled={!revisionFile}
                editorPreferences={editorPreferences}
                onWordWrapChange={onWordWrapChange}
              />
            </ErrorBoundary>
          )}
        </div>
        {(!commitPanelInMenu || commitPanelOpen) && (
          <>
            <ResizeHandle
              className="details-resizer"
              label={t("layout.detailsPanelWidth")}
              orientation="vertical"
              value={detailsSize}
              min={20}
              max={45}
              onChange={setDetailsSize}
              reverse={!commitPanelInMenu}
            />
            <div className="workspace-worktree" hidden={selectedCommit !== null}>
              <ErrorBoundary>
                <WorktreePanel
                  onFileAction={openFileAction}
                  filesDisabled={filesDisabled}
                  filesDisabledReason={filesDisabledReason}
                  onFileHistory={(file, view) => {
                    setSelection(file);
                    setHistoryRequest({ path: file.path, view });
                  }}
                  onStash={stash.create}
                  onCommitMessage={setCommitMessage}
                  head={history?.refs.find((r) => r.kind === "head")?.target ?? null}
                  repositoryPath={repositoryPath}
                  branch={branch}
                  refreshRevision={refreshRevision}
                  onRefresh={onRefresh}
                  selection={selection}
                  setSelection={setSelection}
                  onChanges={setChanges}
                  operation={operation}
                  externalBusy={mutating}
                  onBusyChange={setOperationBusy}
                />
              </ErrorBoundary>
            </div>
            {selectedCommit && (
              <ErrorBoundary resetKey={selectedCommit}>
                <CommitDetailsPanel
                  stash={
                    !!history?.refs.some((ref) => ref.kind === "stash" && ref.target === selectedCommit) ||
                    stash.stashes.some((item) => item.id === selectedCommit)
                  }
                  onStashRewritten={(id) => {
                    setSelectedCommit(id);
                    setCommitFile(null);
                  }}
                  onFileHistory={(path, view) => {
                    setCommitFile(path);
                    setHistoryRequest({ path, view });
                  }}
                  key={selectedCommit}
                  repositoryPath={repositoryPath}
                  commitId={selectedCommit}
                  selectedPath={commitFile}
                  onFile={setCommitFile}
                  onWorktree={showWorktree}
                  githubRepository={history?.githubRepository}
                  onExplain={() => setExplainCommits([selectedCommit])}
                  onCheckout={() => setBranchRequest({ action: "checkout", kind: "commit", name: selectedCommit })}
                  changes={changes}
                  operation={operation}
                  busy={mutating}
                  onBusyChange={setOperationBusy}
                  onRefresh={onRefresh}
                />
              </ErrorBoundary>
            )}
          </>
        )}
      </div>
      {terminalCreated && (
        <Suspense fallback={<div role="status">{t("common.loading")}</div>}>
          <TerminalPanel
            path={repositoryPath}
            view={toolView}
            onViewChange={showToolView}
            busy={mutating || commitOperation.active || !!changes?.conflicts.length}
            onCommandsChange={setToolCommands}
            onLiveCount={reportTerminals}
            refreshRevision={refreshRevision}
            visible={terminalOpen}
            active={active}
            onHide={() => {
              setTerminalOpen(false);
              onRefresh();
              terminalTrigger.current?.focus();
            }}
            onRefresh={onRefresh}
          />
        </Suspense>
      )}
      {fileRequest && (
        <FileDialog
          request={fileRequest}
          repositoryPath={repositoryPath}
          operation={operation}
          onBusyChange={setOperationBusy}
          onClose={() => setFileRequest(null)}
          onDraft={(draft) => {
            setFileRequest(null);
            setFileDraft(draft);
            setDiffMaximized(false);
          }}
          onDeleted={() => {
            setFileRequest(null);
            setSelection(null);
            onRefresh();
          }}
        />
      )}
      {filePicker && (
        <FilePickerDialog
          repositoryPath={repositoryPath}
          revision={selectedCommit ?? history?.refs.find((ref) => ref.kind === "head")?.target ?? null}
          title={t(filePicker === "blame" ? "diff.fileBlame" : "fileHistory.titleAlt")}
          onPick={(path) => {
            if (selectedCommit) setCommitFile(path);
            else
              setRevisionFile({ path, revision: history?.refs.find((ref) => ref.kind === "head")?.target ?? "HEAD" });
            setHistoryRequest({ path, view: filePicker });
          }}
          onClose={() => setFilePicker(null)}
        />
      )}
      {branchRequest && (
        <BranchDialog
          request={branchRequest}
          references={history?.refs ?? []}
          repositoryPath={repositoryPath}
          busy={mutating}
          operation={operation}
          localChanges={changes ? new Set([...changes.staged, ...changes.unstaged].map((file) => file.path)).size : 0}
          onBusyChange={setOperationBusy}
          onClose={() => setBranchRequest(null)}
          onRefresh={onRefresh}
          onCheckout={showWorktree}
          onBranchInWorktree={(name, worktree) => setHeldBranch({ name, worktree })}
          onLocalChanges={setBlockedCheckout}
          onRenamed={(from, to) => updatePins((pins) => renamePin(pins, repositoryKey, from, to))}
        />
      )}
      {blockedCheckout && (
        <CheckoutStashDialog
          label={blockedCheckout.label}
          changes={changes ? new Set([...changes.staged, ...changes.unstaged].map((file) => file.path)).size : 0}
          busy={mutating}
          onClose={() => setBlockedCheckout(null)}
          onStash={(reapply) => void stashAndCheckout(reapply)}
        />
      )}
      {worktrees.dialogs}
      {heldBranch && (
        <BranchWorktreeDialog
          name={heldBranch.name}
          worktree={heldBranch.worktree}
          busy={mutating}
          onClose={() => setHeldBranch(null)}
          onOpen={() => {
            const { path } = heldBranch.worktree;
            setHeldBranch(null);
            onOpenRepository?.(path);
          }}
          onDetach={() => void resolveHeldBranch("detach")}
          onPrune={() => void resolveHeldBranch("prune")}
        />
      )}
      {rewordCommit && (
        <RewordDialog
          commitId={rewordCommit}
          repositoryPath={repositoryPath}
          busy={mutating}
          operation={operation}
          onBusyChange={setOperationBusy}
          onClose={() => setRewordCommit(null)}
          onRefresh={onRefresh}
          onReworded={(id) => {
            setRewordCommit(null);
            setWorktreeSelected(false);
            setSelectedCommit(id);
            setCommitFile(null);
          }}
        />
      )}
      {squashCommits && (
        <SquashDialog
          commitIds={squashCommits}
          repositoryPath={repositoryPath}
          busy={mutating}
          operation={operation}
          onBusyChange={setOperationBusy}
          onClose={() => setSquashCommits(null)}
          onRefresh={onRefresh}
          onSquashed={(id) => {
            setSquashCommits(null);
            setWorktreeSelected(false);
            setSelectedCommit(id);
            setCommitFile(null);
          }}
        />
      )}
      {explainCommits && (
        <CommitExplanationDialog
          repositoryPath={repositoryPath}
          commitIds={explainCommits}
          onClose={() => setExplainCommits(null)}
        />
      )}
      {comparison && (
        <Suspense fallback={null}>
          <CompareDialog
            path={repositoryPath}
            refs={history?.refs ?? []}
            start={comparison}
            preferences={editorPreferences}
            onClose={() => setComparison(null)}
          />
        </Suspense>
      )}
      {upstreamBranch && history?.refs.some((ref) => ref.kind === "local" && ref.name === upstreamBranch) && (
        <UpstreamDialog
          branch={history.refs.find((ref) => ref.kind === "local" && ref.name === upstreamBranch)!}
          references={history.refs}
          repositoryPath={repositoryPath}
          busy={mutating}
          operation={operation}
          onBusyChange={setOperationBusy}
          onClose={() => setUpstreamBranch(null)}
          onRefresh={onRefresh}
        />
      )}
      {gitlabDialog &&
        (() => {
          const props = {
            repositoryPath,
            remotes: remoteList,
            busy: mutating,
            operation,
            onBusyChange: setOperationBusy,
            onClose: () => setGitlabDialog(null),
            onRefresh,
            onDone: (text: string, error?: boolean) => showToast({ text, error }),
            onSettings: () => onConnectHost?.("gitlab"),
          };
          return gitlabDialog === "fork" ? <ForkDialog {...props} /> : <MergeRequestsDialog {...props} />;
        })()}
      {remoteDialog && (
        <RemoteDialog
          remote={remoteDialog.remote}
          remotes={remoteList.map((remote) => remote.name)}
          repositoryPath={repositoryPath}
          busy={mutating}
          operation={operation}
          onBusyChange={setOperationBusy}
          onClose={() => setRemoteDialog(null)}
          onRefresh={onRefresh}
          onFollowUpError={(error) => showToast({ text: message(error), error: true })}
        />
      )}
      {removeRemote && (
        <ConfirmDialog
          title={t("remote.removeTitle", { remote: removeRemote })}
          description={t("remote.removeDescription", { remote: removeRemote })}
          confirm={t("remote.removeConfirm")}
          busy={mutating}
          onConfirm={() => void deleteRemote(removeRemote)}
          onClose={() => setRemoveRemote(null)}
        />
      )}
      {deleteBranches && (
        <DeleteBranchesDialog
          branches={deleteBranches}
          repositoryPath={repositoryPath}
          busy={mutating}
          operation={operation}
          onBusyChange={setOperationBusy}
          onClose={(deleted) => {
            setDeleteBranches(null);
            if (deleted) setPickedBranches([]);
          }}
          onRefresh={onRefresh}
        />
      )}
      {stash.dialogs}
      {tags.dialog}
      {undo.dialog}
      {commitOperation.dialog}
      <CommandPalette
        active={active}
        commands={buildCommands}
        context={{ repository: repositoryName, branch, color: laneOf(branch) }}
        searchCommits={searchCommits}
        onFilterCommits={(query, advanced) => setGraphFilter({ query, advanced, id: Date.now() })}
      />
      <WorkspaceStatusBar
        branch={branch}
        sync={sync}
        fetchStale={fetchStale}
        backgroundFetchError={backgroundFetchError}
        mutating={mutating}
        fetchRemotes={fetchRemotes}
        lastFetch={lastFetch}
        clock={clock}
        repositoryPath={repositoryPath}
        updatedAt={updatedAt}
        appUpdate={appUpdate}
        onSettings={onSettings}
      />
    </div>
  );
}
