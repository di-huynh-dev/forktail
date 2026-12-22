import { GraphVisibilityButton, Icon, WipButton } from "@/core/components/icon/WorkspaceControls";
import { branchColorIndex, branchVisibilityKeys, remoteBranchName, type GraphVisibility } from "@/core/git/graph";
import type { CSSProperties, Dispatch, MouseEvent, ReactNode, RefObject, SetStateAction } from "react";
import { modifierKey } from "@/core/components/command-palette/CommandPalette";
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
}) {
  const { t } = useI18n();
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
          {(
            [
              ["local", t("sidebar.localBranchesHeading"), "git-branch"],
              ["remote", t("sidebar.remotesHeading"), "cloud"],
            ] as const
          ).map(([kind, title, icon]) => {
            const references = history?.refs.filter((reference) => reference.kind === kind) ?? [];
            const visible =
              !references.length ||
              references.some((reference) => !visibility.hiddenBranches?.includes(`${kind}:${reference.name}`));
            const renderReference = (reference: (typeof references)[number], label: string, depth: number) => (
              <div
                onContextMenu={(event) => showBranchMenu(event, kind, reference.name)}
                data-merge-target={kind === "local" && reference.current ? "" : undefined}
                data-graph-hidden={visibility.hiddenBranches?.includes(`${kind}:${reference.name}`) || undefined}
                className={`reference-row ${reference.current ? "sidebar-selected" : ""}${pickedBranches.includes(`${kind}:${reference.name}`) ? " branch-picked" : ""}`}
                style={
                  {
                    "--lane": `var(--lane-${branchColorIndex(kind === "remote" ? remoteBranchName(reference.name) : reference.name)})`,
                    "--ref-depth": depth,
                  } as CSSProperties
                }
                key={reference.name}
              >
                <button
                  {...branchDrag(kind, reference.name)}
                  className={`sidebar-row${mergeDisabled || reference.current ? "" : " ref-draggable"}`}
                  disabled={mutating || bare || (kind === "remote" && reference.name.endsWith("/HEAD"))}
                  title={
                    t("sidebar.multiSelectHint", { modifier: modifierKey }) +
                    (reference.current ? "" : t("graph.ref.doubleClickSuffix"))
                  }
                  onClick={(event) => {
                    const key: BranchKey = `${kind}:${reference.name}`;
                    if (event.metaKey || event.ctrlKey)
                      setPickedBranches((picked) =>
                        picked.includes(key) ? picked.filter((entry) => entry !== key) : [...picked, key],
                      );
                    // A mouse click shows the branch tip so a double-click can check it out without a dialog in the way; the keyboard keeps the dialog.
                    else if (event.detail === 0) {
                      setPickedBranches([]);
                      setBranchRequest({ action: "checkout", kind, name: reference.name });
                    } else if (event.detail === 1) {
                      setPickedBranches([]);
                      setWorktreeSelected(false);
                      setSelectedCommit(reference.target);
                      setCommitFile(null);
                    }
                  }}
                  onDoubleClick={(event) => {
                    if (event.metaKey || event.ctrlKey) return;
                    // The backend reuses a local branch of the same name only when it tracks this remote branch.
                    void checkoutReference(reference);
                  }}
                  onKeyDown={(event) => {
                    const targets = branchTargets(`${kind}:${reference.name}`);
                    if ((event.key === "Delete" || event.key === "Backspace") && canDelete(targets)) {
                      event.preventDefault();
                      setDeleteBranches(targets);
                    }
                  }}
                >
                  <Icon name={icon} />
                  <span title={label === reference.name ? undefined : reference.name}>{label}</span>
                  {reference.current && <Icon name="check" size={12} />}
                </button>
                <GraphVisibilityButton
                  visible={!visibility.hiddenBranches?.includes(`${kind}:${reference.name}`)}
                  label={t(
                    visibility.hiddenBranches?.includes(`${kind}:${reference.name}`)
                      ? "sidebar.showBranch"
                      : "sidebar.hideBranch",
                    { name: reference.name },
                  )}
                  onToggle={() =>
                    setVisibility((value) => {
                      const key = `${kind}:${reference.name}`;
                      const keys = branchVisibilityKeys(kind, [reference.name], history?.refs ?? []);
                      const hidden = value.hiddenBranches ?? [];
                      return {
                        ...value,
                        hiddenBranches: hidden.includes(key)
                          ? hidden.filter((entry) => !keys.includes(entry))
                          : [...new Set([...hidden, ...keys])],
                      };
                    })
                  }
                />
                <CopyButton value={reference.name} label={t("sidebar.copyReferenceName")} />
                {kind === "local" && (
                  <button
                    className="icon-button rename-branch"
                    disabled={mutating || bare}
                    aria-label={t("branch.rename") + ": " + reference.name}
                    title={t("branch.rename") + ": " + reference.name}
                    onClick={() => setBranchRequest({ action: "rename", kind, name: reference.name })}
                  >
                    <Icon name="square-pen" size={12} />
                  </button>
                )}
              </div>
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
                {refTree
                  ? renderFolder(buildRefTree(references), "", 0)
                  : references.map((reference) => renderReference(reference, reference.name, 0))}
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
