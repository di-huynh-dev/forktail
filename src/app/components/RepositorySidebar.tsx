import { GraphVisibilityButton, Icon, WipButton } from "@/core/components/icon/WorkspaceControls";
import { branchVisibilityKeys, type GraphVisibility } from "@/core/git/graph";
import type { CSSProperties, Dispatch, MouseEvent, ReactNode, RefObject, SetStateAction } from "react";
import { BranchRow } from "@/app/components/BranchRow";
import { pinnedRows, pinRef } from "@/pages/branches/utils/pinned-branches";
import { sortBranches, type BranchSort } from "@/pages/branches/utils/branch-age";
import type { BranchKey, RemoteInfo } from "@/pages/branches/types/branches.types";
import CopyButton from "@/core/components/button/CopyButton";
import { buildRefTree, refTreeRefs, type RefTree } from "@/app/utils/ref-tree";
import { LayoutDetails } from "@/core/preferences/LayoutPreferences";
import Skeleton from "@/core/components/feedback/Skeleton";
import { sortTagNames } from "@/core/git/tag-order";
import { useI18n } from "@/core/i18n/i18n";
import type { GitRef, History } from "@/core/types/git.types";
import type { BranchRequest } from "@/pages/branches/components/BranchDialog";
import type useWorktrees from "@/pages/branches/components/WorktreeControls";
import type useStashes from "@/pages/branches/components/StashControls";
import type useTags from "@/pages/branches/components/TagControls";
import type { useBranchMenus } from "@/app/hooks/use-branch-menus";

export function RepositorySidebar({
  sidebarId,
  overlayOpen,
  sidebarOpen,
  sidebarFloats,
  closeFloatingSidebar,
  workspace,
  showGroup,
  groupView,
  toggleSidebar,
  bare,
  setGitlabDialog,
  history,
  visibility,
  showBranchMenu,
  pickedBranches,
  branchDrag,
  mergeDisabled,
  mutating,
  setPickedBranches,
  setBranchRequest,
  setWorktreeSelected,
  setSelectedCommit,
  setCommitFile,
  checkoutReference,
  branchTargets,
  canDelete,
  setDeleteBranches,
  setVisibility,
  showReferenceViewMenu,
  setRemoteDialog,
  refTree,
  remoteList,
  fetchRemotes,
  initialBranch,
  stash,
  worktrees,
  tags,
  tagsDescending,
  setTagsDescending,
  selectedCommit,
  branchSort,
  setBranchSort,
  pinned,
  togglePinned,
  clock,
}: {
  sidebarId: string;
  overlayOpen: boolean;
  sidebarOpen: boolean;
  sidebarFloats: boolean;
  closeFloatingSidebar: () => void;
  workspace: RefObject<HTMLDivElement | null>;
  showGroup: boolean;
  groupView: ReactNode;
  toggleSidebar: () => void;
  bare: boolean;
  setGitlabDialog: Dispatch<SetStateAction<"fork" | "merge-requests" | null>>;
  history: History | null;
  visibility: GraphVisibility;
  showBranchMenu: (event: MouseEvent, kind: "local" | "remote", name: string) => void;
  pickedBranches: BranchKey[];
  branchDrag: ReturnType<typeof useBranchMenus>["branchDrag"];
  mergeDisabled: boolean;
  mutating: boolean;
  setPickedBranches: Dispatch<SetStateAction<BranchKey[]>>;
  setBranchRequest: Dispatch<SetStateAction<BranchRequest | null>>;
  setWorktreeSelected: Dispatch<SetStateAction<boolean>>;
  setSelectedCommit: Dispatch<SetStateAction<string | null>>;
  setCommitFile: Dispatch<SetStateAction<string | null>>;
  checkoutReference: (reference: GitRef) => Promise<void>;
  branchTargets: (key: BranchKey) => BranchKey[];
  canDelete: (keys: BranchKey[]) => boolean;
  setDeleteBranches: Dispatch<SetStateAction<BranchKey[] | null>>;
  setVisibility: Dispatch<SetStateAction<GraphVisibility>>;
  showReferenceViewMenu: (event: MouseEvent, remote?: string, remotesSection?: boolean) => void;
  setRemoteDialog: Dispatch<SetStateAction<{ remote: RemoteInfo | null } | null>>;
  refTree: boolean;
  remoteList: RemoteInfo[];
  fetchRemotes: (remote: string | null) => Promise<void>;
  initialBranch: string | null;
  stash: ReturnType<typeof useStashes>;
  worktrees: ReturnType<typeof useWorktrees>;
  tags: ReturnType<typeof useTags>;
  tagsDescending: boolean;
  setTagsDescending: Dispatch<SetStateAction<boolean>>;
  selectedCommit: string | null;
  branchSort: BranchSort;
  setBranchSort: Dispatch<SetStateAction<BranchSort>>;
  pinned: string[];
  togglePinned: (ref: string) => void;
  clock: number;
}) {
  const { t } = useI18n();
  const rowProps = {
    refs: history?.refs ?? [],
    clock,
    visibility,
    setVisibility,
    showBranchMenu,
    pickedBranches,
    setPickedBranches,
    branchDrag,
    mergeDisabled,
    disabled: mutating || bare,
    setBranchRequest,
    checkoutReference,
    branchTargets,
    canDelete,
    setDeleteBranches,
    onSelect: (reference: GitRef) => {
      setWorktreeSelected(false);
      setSelectedCommit(reference.target);
      setCommitFile(null);
    },
  };
  return (
    <aside
      id={sidebarId}
      className="repository-sidebar"
      inert={overlayOpen || !sidebarOpen}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !sidebarFloats || event.defaultPrevented) return;
        event.preventDefault();
        closeFloatingSidebar();
        workspace.current
          ?.querySelector<HTMLButtonElement>(showGroup ? ".group-view-toggle" : ".sidebar-toggle")
          ?.focus();
      }}
      aria-label={showGroup ? t("groups.repositoryGroup") : t("sidebar.references")}
    >
      {showGroup ? (
        groupView
      ) : (
        <div className="sidebar-scroll">
          <div className="sidebar-heading">
            {t("common.repository")}
            <div className="sidebar-heading-actions">
              <WipButton label={t("repository.options")} icon="ellipsis" className="icon-only" />
              <button
                className="icon-button collapse-sidebar"
                onClick={toggleSidebar}
                title={t("layout.hideRepositoryPanel")}
                aria-label={t("layout.hideRepositoryPanel")}
              >
                <Icon name="chevron-down" size={14} />
              </button>
            </div>
          </div>
          <button
            type="button"
            className="sidebar-row"
            disabled={bare}
            onClick={() => setGitlabDialog("merge-requests")}
          >
            <Icon name="git-pull-request" size={14} />
            <span>{t("repository.pullRequests")}</span>
          </button>
          {pinned.length > 0 && (
            <LayoutDetails section="refs:pinned" className="reference-section">
              <summary>
                <Icon name="chevron-down" size={12} />
                {t("sidebar.pinnedHeading")}
              </summary>
              {pinnedRows(pinned, history?.refs ?? []).map(({ ref, kind, name, reference }) =>
                reference ? (
                  <BranchRow
                    {...rowProps}
                    kind={kind}
                    reference={reference}
                    label={name}
                    depth={0}
                    pinnedGroup
                    pinned
                    onPin={() => togglePinned(ref)}
                    key={ref}
                  />
                ) : (
                  <div className="reference-row branch-unavailable" key={ref}>
                    <span className="sidebar-row">
                      <Icon name={kind === "local" ? "git-branch" : "cloud"} />
                      <span title={name}>{name}</span>
                      {history && <small title={t("sidebar.branchUnavailable")}>{t("sidebar.unavailable")}</small>}
                    </span>
                    {history && (
                      <button
                        type="button"
                        className="icon-button"
                        aria-label={t("sidebar.unpinNamed", { name })}
                        title={t("sidebar.unpinNamed", { name })}
                        onClick={() => togglePinned(ref)}
                      >
                        <Icon name="x" size={12} />
                      </button>
                    )}
                  </div>
                ),
              )}
            </LayoutDetails>
          )}
          {(
            [
              ["local", t("sidebar.localBranchesHeading")],
              ["remote", t("sidebar.remotesHeading")],
            ] as const
          ).map(([kind, title]) => {
            const references = history?.refs.filter((reference) => reference.kind === kind) ?? [];
            const visible =
              !references.length ||
              references.some((reference) => !visibility.hiddenBranches?.includes(`${kind}:${reference.name}`));
            const sorted = sortBranches(references, branchSort);
            const renderReference = (reference: GitRef, label: string, depth: number) => (
              <BranchRow
                {...rowProps}
                pinned={pinned.includes(pinRef(kind, reference.name))}
                onPin={() => togglePinned(pinRef(kind, reference.name))}
                kind={kind}
                reference={reference}
                label={label}
                depth={depth}
                key={reference.name}
              />
            );
            const renderFolder = (
              node: RefTree<(typeof references)[number]>,
              path: string,
              depth: number,
            ): ReactNode => (
              <>
                {node.folders.map(([name, folder]) => {
                  const names = refTreeRefs(folder).map((reference) => reference.name);
                  const folderVisible = names.some((name) => !visibility.hiddenBranches?.includes(`${kind}:${name}`));
                  const keys = branchVisibilityKeys(kind, names, history?.refs ?? []);
                  return (
                    <LayoutDetails
                      section={`refs:${kind}:${path}${name}`}
                      className="ref-folder"
                      key={`folder:${name}`}
                    >
                      <summary
                        onContextMenu={(event) =>
                          showReferenceViewMenu(event, kind === "remote" && !path ? name : undefined)
                        }
                        data-graph-hidden={folderVisible ? undefined : true}
                        style={{ "--ref-depth": depth } as CSSProperties}
                      >
                        <Icon name="chevron-down" size={12} />
                        <Icon name="folder-open" size={14} />
                        <span>{name}</span>
                        <GraphVisibilityButton
                          visible={folderVisible}
                          label={t(folderVisible ? "sidebar.hideBranchesIn" : "sidebar.showBranchesIn", {
                            name: `${path}${name}`,
                          })}
                          onToggle={() =>
                            setVisibility((value) => {
                              const hidden = value.hiddenBranches ?? [];
                              return {
                                ...value,
                                hiddenBranches: folderVisible
                                  ? [...new Set([...hidden, ...keys])]
                                  : hidden.filter((key) => !keys.includes(key)),
                              };
                            })
                          }
                        />
                      </summary>
                      {renderFolder(folder, `${path}${name}/`, depth + 1)}
                    </LayoutDetails>
                  );
                })}
                {node.leaves.map(({ label, ref }) => renderReference(ref, label, depth))}
              </>
            );
            return (
              <LayoutDetails
                section={`refs:${kind}`}
                defaultOpen={false}
                className={`reference-section${visible ? "" : " graph-refs-hidden"}`}
                key={kind}
              >
                <summary onContextMenu={(event) => showReferenceViewMenu(event, undefined, kind === "remote")}>
                  <Icon name="chevron-down" size={12} />
                  {title}
                  <button
                    type="button"
                    className="tag-sort-toggle"
                    data-descending={branchSort === "recent" || undefined}
                    aria-pressed={branchSort === "recent"}
                    aria-label={t("sidebar.sortByLastCommit")}
                    title={t(branchSort === "recent" ? "sidebar.sortedByLastCommit" : "sidebar.sortByLastCommit")}
                    onClick={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      setBranchSort((value) => (value === "recent" ? "name" : "recent"));
                    }}
                  >
                    <Icon name={branchSort === "recent" ? "arrow-down" : "arrow-down-a-z"} size={14} />
                  </button>
                  {kind === "remote" && (
                    <button
                      type="button"
                      className="icon-button section-action"
                      disabled={mutating || bare}
                      aria-label={t("remote.addEllipsis")}
                      title={t("remote.addEllipsis")}
                      onClick={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        setRemoteDialog({ remote: null });
                      }}
                    >
                      <Icon name="plus" size={12} />
                    </button>
                  )}
                  <GraphVisibilityButton
                    visible={visible}
                    label={t(
                      kind === "local"
                        ? visible
                          ? "sidebar.hideAllLocalBranches"
                          : "sidebar.showAllLocalBranches"
                        : visible
                          ? "sidebar.hideAllRemoteBranches"
                          : "sidebar.showAllRemoteBranches",
                    )}
                    onToggle={() =>
                      setVisibility((value) => {
                        const hidden = value.hiddenBranches ?? [];
                        const allHidden =
                          references.length > 0 &&
                          references.every((reference) => hidden.includes(`${kind}:${reference.name}`));
                        const keys = branchVisibilityKeys(
                          kind,
                          references.map((reference) => reference.name),
                          history?.refs ?? [],
                        );
                        return {
                          ...value,
                          hiddenBranches: allHidden
                            ? hidden.filter((key) => !key.startsWith(`${kind}:`) && !keys.includes(key))
                            : [...new Set([...hidden, ...keys])],
                        };
                      })
                    }
                  />
                </summary>
                {refTree && branchSort === "name"
                  ? renderFolder(buildRefTree(sorted), "", 0)
                  : sorted.map((reference) => renderReference(reference, reference.name, 0))}
                {/* A remote without fetched branches still has a row, for its menu and a first fetch. */}
                {kind === "remote" &&
                  remoteList
                    .filter((remote) => !references.some((reference) => reference.name.startsWith(`${remote.name}/`)))
                    .map((remote) => (
                      <div
                        className="reference-row remote-empty"
                        key={`remote:${remote.name}`}
                        onContextMenu={(event) => showReferenceViewMenu(event, remote.name)}
                      >
                        <button
                          type="button"
                          className="sidebar-row"
                          disabled={mutating || bare}
                          title={t("remote.fetchFirstHint", { url: remote.fetchUrl })}
                          onDoubleClick={() => void fetchRemotes(remote.name)}
                        >
                          <Icon name="cloud" />
                          <span>{remote.name}</span>
                          <small>{t("remote.noBranches")}</small>
                        </button>
                      </div>
                    ))}
                {!history && <Skeleton rows={3} label={t("sidebar.readingReferences")} />}
                {history && !history.refs.some((reference) => reference.kind === kind) && (
                  <p className="sidebar-empty">
                    {kind === "local"
                      ? (initialBranch ?? t("sidebar.noLocalBranches"))
                      : t("sidebar.noRemoteReferences")}
                  </p>
                )}
              </LayoutDetails>
            );
          })}
          {stash.sidebar}
          {worktrees.sidebar}
          <LayoutDetails
            section="refs:tags"
            defaultOpen={false}
            className={`reference-section${visibility.tags ? "" : " graph-refs-hidden"}`}
          >
            <summary onContextMenu={tags.showSectionMenu}>
              <Icon name="chevron-down" size={12} />
              {t("sidebar.tagsHeading")}
              <button
                type="button"
                className="tag-sort-toggle"
                data-descending={tagsDescending || undefined}
                aria-label={t("sidebar.sortTags", {
                  direction: tagsDescending ? t("changes.sort.ascendingLower") : t("changes.sort.descendingLower"),
                })}
                title={tagsDescending ? t("changes.sort.descending") : t("changes.sort.ascending")}
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  setTagsDescending((value) => !value);
                }}
              >
                <Icon name={tagsDescending ? "arrow-down-z-a" : "arrow-down-a-z"} size={14} />
              </button>
              <GraphVisibilityButton
                visible={visibility.tags}
                label={visibility.tags ? t("sidebar.hideAllTags") : t("graph.showAllTags")}
                onToggle={() => setVisibility((value) => ({ ...value, tags: !value.tags }))}
              />
            </summary>
            {sortTagNames(
              history?.refs.filter((reference) => reference.kind === "tag") ?? [],
              (reference) => reference.name,
              tagsDescending,
            ).map((reference) => (
              <div
                className={`reference-row tag-row${selectedCommit === reference.target ? " sidebar-selected" : ""}`}
                key={reference.name}
                onContextMenu={(event) => {
                  event.preventDefault();
                  tags.showMenu(reference.name, event.clientX, event.clientY);
                }}
              >
                <button
                  className="sidebar-row"
                  title={t("tag.revealHint")}
                  onClick={() => tags.reveal(reference.name)}
                  onDoubleClick={() => {
                    if (!mutating && !bare) setBranchRequest({ action: "checkout", kind: "tag", name: reference.name });
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Delete" || event.key === "Backspace") {
                      event.preventDefault();
                      tags.remove(reference.name);
                    }
                  }}
                >
                  <Icon name="tag" />
                  <span>{reference.name}</span>
                </button>
                <CopyButton value={reference.name} label={t("sidebar.copyReferenceName")} />
              </div>
            ))}
            {history && !history.refs.some((reference) => reference.kind === "tag") && (
              <p className="sidebar-empty">{t("sidebar.noTags")}</p>
            )}
          </LayoutDetails>
        </div>
      )}
    </aside>
  );
}
