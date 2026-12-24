import type { BranchKey, RemoteInfo } from "@/pages/branches/types/branches.types";
import { canFastForward } from "@/core/git/graph";
import { Menu, type MenuOptions } from "@tauri-apps/api/menu";
import { LogicalPosition } from "@tauri-apps/api/dpi";
import { toWindowPoint } from "@/core/utils/zoom";
import { showToast } from "@/core/components/feedback/Toasts";
import { branchDragHandlers } from "@/pages/history/utils/branch-drag";
import gitApi from "@/core/services/git.api";
import { openLink } from "@/core/links/open-link";
import { remoteWebUrl } from "@/pages/branches/utils/remote-web";
import branchesApi from "@/pages/branches/services/api";
import { branchCopyItems } from "@/app/utils/branch-copy-items";
import { checkoutCommand } from "@/pages/branches/utils/checkout-command";
import { pinRef } from "@/pages/branches/utils/pinned-branches";
import type { BranchSort } from "@/pages/branches/utils/branch-age";
import type { Dispatch, MouseEvent, RefObject, SetStateAction } from "react";
import { useI18n } from "@/core/i18n/i18n";
import type { GitRef, History } from "@/core/types/git.types";
import type { BranchRequest } from "@/pages/branches/components/BranchDialog";
import type useCommitOperation from "@/pages/history/components/CommitOperationControls";
import type useWorktrees from "@/pages/branches/components/WorktreeControls";

export function useBranchMenus({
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
  onCompare,
  createRequestLabel,
  onCreateRequest,
}: {
  pickedBranches: BranchKey[];
  mutating: boolean;
  bare: boolean;
  currentBranch: string | null;
  history: History | null;
  mergeDisabled: boolean;
  mergeSources: { ref: string; name: string; remote: boolean }[];
  branch: string;
  commitOperation: ReturnType<typeof useCommitOperation>;
  repositoryPath: string;
  remoteList: RemoteInfo[];
  setRemoteDialog: Dispatch<SetStateAction<{ remote: RemoteInfo | null } | null>>;
  setRemoveRemote: Dispatch<SetStateAction<string | null>>;
  operation: RefObject<boolean>;
  setOperationBusy: (value: boolean) => void;
  onRefresh: () => void;
  fetchRemotes: (remote: string | null) => Promise<void>;
  setGitlabDialog: Dispatch<SetStateAction<"fork" | "merge-requests" | null>>;
  refTree: boolean;
  setRefTree: Dispatch<SetStateAction<boolean>>;
  branchSort: BranchSort;
  setBranchSort: Dispatch<SetStateAction<BranchSort>>;
  pinned: string[];
  togglePinned: (ref: string) => void;
  remoteOf: (name: string) => string;
  checkoutReference: (reference: GitRef) => Promise<void>;
  worktrees: ReturnType<typeof useWorktrees>;
  setUpstreamBranch: Dispatch<SetStateAction<string | null>>;
  setBranchRequest: Dispatch<SetStateAction<BranchRequest | null>>;
  setDeleteBranches: Dispatch<SetStateAction<BranchKey[] | null>>;
  onCompare: (kind: "local" | "remote", name: string) => void;
  createRequestLabel: string;
  onCreateRequest?: (kind: "local" | "remote", name: string) => void;
}) {
  const { t, message } = useI18n();
  // Cmd/Ctrl-click selects multiple branches; the menu and Delete act on the selection when the row is part of it.
  const branchTargets = (key: BranchKey) => (pickedBranches.includes(key) ? pickedBranches : [key]);
  const canDelete = (keys: BranchKey[]) =>
    !mutating && !bare && keys.every((key) => key !== `local:${currentBranch}` && !key.endsWith("/HEAD"));
  // When HEAD can fast-forward, the menu offers moving the pointer or an explicit merge commit.
  const mergeItems = (kind: string, name: string) => {
    const ref = `refs/${kind === "local" ? "heads" : "remotes"}/${name}`,
      head = history?.refs.find((r) => r.kind === "head")?.target ?? null;
    const target = history?.refs.find((r) => r.kind === kind && r.name === name)?.target;
    const enabled = !mergeDisabled && mergeSources.some((item) => item.ref === ref);
    return [
      ...(target && canFastForward(history?.commits ?? [], head, target)
        ? [
            {
              id: `fast-forward:${ref}`,
              text: t("merge.fastForwardTo", { branch, source: name }),
              enabled,
              action: () => commitOperation.merge(ref, "fast-forward", head, currentBranch),
            },
          ]
        : []),
      {
        id: `merge:${ref}`,
        text: t("merge.sourceIntoBranch", { source: name, branch }),
        enabled,
        action: () => commitOperation.merge(ref, "no-ff", head, currentBranch),
      },
    ];
  };
  const showMergeMenu = (kind: string, name: string, x: number, y: number) =>
    void Menu.new({ items: mergeItems(kind, name) })
      .then((menu) => menu.popup(new LogicalPosition(...toWindowPoint(x, y))))
      .catch((cause) => showToast({ text: String(cause), error: true }));
  const branchDrag = (kind: "local" | "remote", name: string) => {
    const source = mergeSources.find((item) => item.ref === `refs/${kind === "local" ? "heads" : "remotes"}/${name}`);
    return source && !mergeDisabled
      ? branchDragHandlers(t("merge.sourceIntoBranch", { source: name, branch }), (x, y) =>
          showMergeMenu(kind, name, x, y),
        )
      : {};
  };
  async function openRemoteInBrowser(remote: string, branch: string | null) {
    try {
      const remotes = await gitApi.gitlabRemotes({ path: repositoryPath, instances: [] });
      const location = remotes.find((item) => item.name === remote);
      const url = location ? remoteWebUrl(location, branch) : null;
      const info = remoteList.find((item) => item.name === remote);
      openLink({
        provider: "web",
        url,
        instance: url ? new URL(url).origin : "",
        fix: info && { label: t("remote.edit", { remote }), run: () => setRemoteDialog({ remote: info }) },
      });
    } catch (cause) {
      showToast({ text: String(cause), error: true });
    }
  }
  const remoteItems = (remote: string) => {
    const info = remoteList.find((item) => item.name === remote);
    return [
      {
        id: "edit-remote",
        text: t("remote.edit", { remote }),
        enabled: !mutating && !!info,
        action: () => {
          if (info) setRemoteDialog({ remote: info });
        },
      },
      {
        id: "remove-remote",
        text: t("remote.remove", { remote }),
        enabled: !mutating && !!info,
        action: () => setRemoveRemote(remote),
      },
    ];
  };
  async function deleteRemote(remote: string) {
    if (operation.current) return;
    operation.current = true;
    setOperationBusy(true);
    try {
      await branchesApi.removeRemote({ path: repositoryPath, name: remote });
      setRemoveRemote(null);
      showToast({ text: t("remote.removed", { remote }) });
    } catch (error) {
      setRemoveRemote(null);
      showToast({ text: message(String(error)), error: true });
    } finally {
      operation.current = false;
      setOperationBusy(false);
      onRefresh();
    }
  }
  const showReferenceViewMenu = (event: MouseEvent, remote?: string, remotesSection = !!remote) => {
    event.preventDefault();
    void Menu.new({
      items: [
        ...(remote
          ? [
              {
                id: "fetch-remote",
                text: t("fetch.remote", { remote }),
                enabled: !mutating,
                action: () => void fetchRemotes(remote),
              },
              {
                id: "open-remote",
                text: t("remote.openInBrowser", { remote }),
                action: () => void openRemoteInBrowser(remote, null),
              },
              ...remoteItems(remote),
              { item: "Separator" as const },
            ]
          : []),
        ...(remotesSection
          ? [
              {
                id: "add-remote",
                text: t("remote.addEllipsis"),
                enabled: !mutating && !bare,
                action: () => setRemoteDialog({ remote: null }),
              },
              {
                id: "gitlab-fork",
                text: t("gitlabRemotes.forkEllipsis"),
                enabled: !mutating && !bare && remoteList.length > 0,
                action: () => setGitlabDialog("fork"),
              },
            ]
          : []),
        {
          id: "ref-tree",
          text: t("sidebar.groupByFolder"),
          checked: refTree,
          action: () => setRefTree((value) => !value),
        },
        {
          id: "branch-sort",
          text: t("sidebar.sortByLastCommit"),
          checked: branchSort === "recent",
          action: () => setBranchSort((value) => (value === "recent" ? "name" : "recent")),
        },
      ],
    })
      .then((menu) => menu.popup(new LogicalPosition(...toWindowPoint(event.clientX, event.clientY))))
      .catch((cause) => showToast({ text: String(cause), error: true }));
  };
  // One branch menu for the sidebar and the labels in the graph: the label is the branch.
  const branchMenuItems = (kind: "local" | "remote", name: string): MenuOptions["items"] => {
    const targets = branchTargets(`${kind}:${name}`);
    const remote = kind === "remote" ? remoteOf(name) : null;
    const reference = history?.refs.find((item) => item.kind === kind && item.name === name);
    const current = kind === "local" && name === currentBranch;
    const head = history?.refs.find((item) => item.kind === "head")?.target ?? null;
    const symbolic = name.endsWith("/HEAD");
    return [
      ...(reference && !current && !symbolic
        ? [
            {
              id: "checkout-branch",
              text: t("repository.checkoutNamed", { name }),
              enabled: !mutating && !bare && !commitOperation.disabled,
              action: () => void checkoutReference(reference),
            },
          ]
        : []),
      ...(current ? [] : mergeItems(kind, name)),
      ...(reference && !current && !symbolic && currentBranch
        ? [
            {
              id: "rebase-onto-branch",
              text: t("graph.menu.rebaseBranchOnto", { branch: currentBranch, onto: name }),
              enabled: !commitOperation.disabled,
              action: () => void commitOperation.openRebase(reference.target, false, head, currentBranch),
            },
          ]
        : []),
      ...(reference && !symbolic
        ? [{ id: "compare-branch", text: t("compare.menu"), action: () => onCompare(kind, name) }]
        : []),
      { item: "Separator" as const },
      ...(remote
        ? [
            {
              id: "fetch-remote",
              text: t("fetch.remote", { remote }),
              enabled: !mutating,
              action: () => void fetchRemotes(remote),
            },
            {
              id: "open-remote",
              text: t("remote.openInBrowser", { remote }),
              action: () => void openRemoteInBrowser(remote, null),
            },
            ...remoteItems(remote),
            ...(symbolic
              ? []
              : [
                  {
                    id: "open-remote-branch",
                    text: t("remote.openBranchInBrowser"),
                    action: () => void openRemoteInBrowser(remote, name.slice(remote.length + 1)),
                  },
                ]),
          ]
        : []),
      ...(symbolic || !onCreateRequest
        ? []
        : [
            {
              id: "create-merge-request",
              text: createRequestLabel,
              enabled: remoteList.length > 0,
              action: () => onCreateRequest(kind, name),
            },
          ]),
      ...(symbolic
        ? []
        : [
            {
              id: "create-worktree",
              text: t("worktrees.createFrom", { name }),
              enabled: !worktrees.disabled,
              action: () => worktrees.create({ kind, name }),
            },
          ]),
      ...(kind === "local" && reference
        ? [
            {
              id: "set-upstream",
              text: reference.upstream
                ? t("upstream.changeNamed", { upstream: reference.upstream })
                : t("upstream.setEllipsis"),
              enabled: !mutating && !bare,
              action: () => setUpstreamBranch(name),
            },
          ]
        : []),
      ...(kind === "local"
        ? [
            {
              id: "rename-branch",
              text: t("branch.renameEllipsis"),
              enabled: !mutating && !bare && !commitOperation.disabled,
              action: () => setBranchRequest({ action: "rename", kind: "local", name }),
            },
          ]
        : []),
      { item: "Separator" as const },
      ...(symbolic
        ? []
        : [
            {
              id: "pin-branch",
              text: t(pinned.includes(pinRef(kind, name)) ? "sidebar.unpinBranch" : "sidebar.pinBranch"),
              action: () => togglePinned(pinRef(kind, name)),
            },
          ]),
      ...branchCopyItems({
        name,
        command: checkoutCommand({ kind, name, remote, refs: history?.refs ?? [] }),
        t,
        copy: (text, done) =>
          void navigator.clipboard.writeText(text).then(
            () => showToast({ text: done }),
            () => showToast({ text: t("copy.failed"), error: true }),
          ),
      }),
      { item: "Separator" as const },
      {
        id: "delete-branch",
        text: targets.includes(`local:${currentBranch}`)
          ? t("sidebar.cannotDeleteCurrentBranch")
          : targets.length > 1
            ? t("sidebar.deleteBranchesCount", { count: targets.length })
            : t("sidebar.deleteBranch"),
        enabled: canDelete(targets),
        action: () => setDeleteBranches(targets),
      },
    ];
  };
  const showBranchMenu = (event: MouseEvent, kind: "local" | "remote", name: string) => {
    event.preventDefault();
    void Menu.new({ items: branchMenuItems(kind, name) })
      .then((menu) => menu.popup(new LogicalPosition(...toWindowPoint(event.clientX, event.clientY))))
      .catch((cause) => showToast({ text: String(cause), error: true }));
  };
  return {
    branchTargets,
    canDelete,
    mergeItems,
    showMergeMenu,
    branchDrag,
    deleteRemote,
    showReferenceViewMenu,
    branchMenuItems,
    showBranchMenu,
  };
}
