import {
  type Dispatch,
  type HTMLAttributes,
  type RefObject,
  type SetStateAction,
  useEffect,
  useRef,
  useState,
} from "react";
import { Menu, type MenuOptions } from "@tauri-apps/api/menu";
import { LogicalPosition } from "@tauri-apps/api/dpi";
import { toWindowPoint } from "@/core/utils/zoom";
import {
  resetModeNames,
  type Commit,
  type GitRef,
  type History,
  type ResetMode,
  type StashAction,
  type WorktreeSource,
} from "@/core/types/git.types";
import { branchDragHandlers } from "../utils/branch-drag";
import { showToast } from "@/core/components/feedback/Toasts";
import {
  columnMenuItems,
  readGraphColumnOrder,
  readGraphColumns,
  type FittedColumns,
  type GraphColumnId,
  type GraphColumns,
} from "../utils/graph-columns";
import { openLink } from "@/core/links/open-link";
import { useI18n } from "@/core/i18n/i18n";
import type { GraphPreferences } from "@/core/preferences/graph-preferences";

export function useGraphMenus({
  active,
  dragging,
  setColumnDrag,
  history,
  onMerge,
  mergeDisabled,
  onCreateBranch,
  onCherryPick,
  onRevert,
  onRebase,
  onExplain,
  pickedIds,
  stashIds,
  setPicked,
  picked,
  onSelect,
  onDrop,
  commitOperationDisabled,
  onReset,
  onCheckoutCommit,
  branchDisabled,
  onTag,
  onCreateWorktree,
  mergeItems,
  onReword,
  onSquash,
  branchMenuItems,
  onStashAction,
  stashDisabled,
  columns,
  setColumns,
  setColumnOrder,
  fit,
  onToggleAvatars,
  avatars,
  timeSeparators,
  toggleAid,
  aids,
  columnMenuExtras,
}: {
  active: boolean;
  dragging: RefObject<{
    id: GraphColumnId;
    pointer: number;
    x: number;
    active: boolean;
    target: GraphColumnId | null;
    after: boolean;
  } | null>;
  setColumnDrag: Dispatch<SetStateAction<{ id: GraphColumnId; target: GraphColumnId | null; after: boolean } | null>>;
  history: History;
  onMerge: ((reference: GitRef, x: number, y: number) => void) | undefined;
  mergeDisabled: boolean;
  onCreateBranch: ((id: string) => void) | undefined;
  onCherryPick: ((commits: Commit[]) => void) | undefined;
  onRevert: ((commit: Commit) => void) | undefined;
  onRebase: ((onto: string, interactive: boolean) => void) | undefined;
  onExplain: ((ids: string[]) => void) | undefined;
  pickedIds: string[];
  stashIds: Set<string>;
  setPicked: Dispatch<SetStateAction<{ ids: string[]; anchor: string } | null>>;
  picked: { ids: string[]; anchor: string } | null;
  onSelect: (id: string) => void;
  onDrop: ((ids: string[], onto: string) => void) | undefined;
  commitOperationDisabled: boolean | undefined;
  onReset: ((id: string, mode: ResetMode) => void) | undefined;
  onCheckoutCommit: ((id: string) => void) | undefined;
  branchDisabled: boolean;
  onTag: ((id: string) => void) | undefined;
  onCreateWorktree: ((source: WorktreeSource) => void) | undefined;
  mergeItems: ((reference: GitRef) => NonNullable<MenuOptions["items"]>) | undefined;
  onReword: ((id: string) => void) | undefined;
  onSquash: ((ids: string[]) => void) | undefined;
  branchMenuItems: ((kind: "local" | "remote", name: string) => MenuOptions["items"]) | undefined;
  onStashAction: ((id: string, action: StashAction) => void) | undefined;
  stashDisabled: boolean;
  columns: GraphColumns;
  setColumns: Dispatch<SetStateAction<GraphColumns>>;
  setColumnOrder: Dispatch<SetStateAction<("graph" | "refs" | "commit" | "author" | "sha" | "date")[]>>;
  fit: FittedColumns;
  onToggleAvatars: (() => void) | undefined;
  avatars: boolean;
  timeSeparators: boolean;
  toggleAid: (key: keyof GraphPreferences) => void;
  aids: GraphPreferences;
  columnMenuExtras: NonNullable<MenuOptions["items"]>;
}) {
  const { t } = useI18n();
  const menu = useRef<Menu | null>(null);
  const menuRequest = useRef(0);
  const [menuError, setMenuError] = useState<{ title: string; detail: string } | null>(null);
  useEffect(
    () => () => {
      ++menuRequest.current;
      void menu.current?.close().catch(() => {});
    },
    [],
  );
  useEffect(() => {
    if (active) return;
    ++menuRequest.current;
    void menu.current?.close().catch(() => {});
    menu.current = null;
    dragging.current = null;
    setColumnDrag(null);
  }, [active]);
  async function showMenu(items: MenuOptions["items"], left: number, top: number, title: string) {
    if (!active) return;
    const request = ++menuRequest.current;
    const previous = menu.current;
    menu.current = null;
    setMenuError(null);
    try {
      await previous?.close();
      const next = await Menu.new({ items });
      if (request !== menuRequest.current) {
        await next.close();
        return;
      }
      menu.current = next;
      await next.popup(new LogicalPosition(...toWindowPoint(left, top)));
    } catch (cause) {
      if (request === menuRequest.current) setMenuError({ title, detail: String(cause) });
    }
  }
  const currentRef = history.refs.find((reference) => reference.kind === "local" && reference.current);
  const mergeable = (reference: GitRef) =>
    !!currentRef &&
    ((reference.kind === "local" && !reference.current) ||
      (reference.kind === "remote" && !reference.name.endsWith("/HEAD")));
  const refDragHandlers = (reference: GitRef): HTMLAttributes<HTMLSpanElement> | undefined =>
    onMerge && !mergeDisabled && mergeable(reference)
      ? branchDragHandlers(t("merge.sourceIntoBranch", { source: reference.name, branch: currentRef!.name }), (x, y) =>
          onMerge(reference, x, y),
        )
      : undefined;
  // Rewording rewrites the checked-out branch, so it is offered only for commits in its history.
  function onCurrentBranch(id: string) {
    const parents = new Map(history.commits.map((commit) => [commit.id, commit.parents]));
    const head = history.refs.find((reference) => reference.kind === "head")?.target;
    const pending = head ? [head] : [];
    const seen = new Set<string>();
    while (pending.length) {
      const next = pending.pop()!;
      if (next === id) return true;
      if (seen.has(next)) continue;
      seen.add(next);
      pending.push(...(parents.get(next) ?? []));
    }
    return false;
  }
  /** Selects the commit (or keeps the multi-selection) and returns its menu, or null when there is none. */
  function commitMenuItems(id: string): MenuOptions["items"] | null {
    if (!onCreateBranch && !onCherryPick && !onRevert && !onRebase && !onExplain) return null;
    const ids = pickedIds.includes(id) ? pickedIds : [id];
    const commits = history.commits.filter((commit) => ids.includes(commit.id) && !stashIds.has(commit.id)).reverse();
    setPicked({ ids, anchor: picked?.anchor ?? id });
    onSelect(id);
    const commit = history.commits.find((item) => item.id === id);
    const github = history.githubRepository;
    // Squash and drop rewrite the checked-out branch and don't handle merge commits.
    const rewritable =
      commits.length > 0 && commits.every((item) => item.parents.length < 2 && onCurrentBranch(item.id));
    const parentOfFirst =
      commits.length === 1 ? history.commits.find((item) => item.id === commits[0].parents[0]) : undefined;
    const squashable =
      rewritable &&
      (commits.length === 1
        ? commits[0].parents.length === 1 && (parentOfFirst?.parents.length ?? 1) < 2
        : commits.every((item, index) => index === 0 || item.parents[0] === commits[index - 1].id));
    const rewriteItems: MenuOptions["items"] = [
      ...(onDrop
        ? [
            {
              id: "drop-commits",
              text:
                commits.length > 1 ? t("graph.menu.dropCount", { count: commits.length }) : t("graph.menu.dropCommit"),
              enabled: !commitOperationDisabled && rewritable && commits[0].parents.length === 1,
              action: () =>
                onDrop(
                  commits.map((item) => item.id),
                  commits[0].parents[0],
                ),
            },
          ]
        : []),
      ...(onRebase
        ? [
            {
              id: "rebase",
              text: t("graph.menu.rebaseOnto"),
              enabled: !commitOperationDisabled && commits.length === 1 && commits[0].parents.length < 2,
              action: () => onRebase(id, false),
            },
            {
              id: "interactive-rebase",
              text: t("graph.menu.interactiveRebase"),
              enabled: !commitOperationDisabled && commits.length === 1 && commits[0].parents.length < 2,
              action: () => onRebase(id, true),
            },
          ]
        : []),
      ...(onReset && (onDrop || onRebase) ? [{ item: "Separator" as const }] : []),
      ...(onReset
        ? [
            {
              id: "reset-here",
              text: t("graph.menu.resetTo"),
              enabled: !commitOperationDisabled && commits.length === 1,
              items: resetModeNames.map((mode) => ({
                id: `reset-${mode}`,
                text: t(`reset.${mode}Description`),
                action: () => onReset(id, mode),
              })),
            },
          ]
        : []),
    ];
    return [
      ...(onCheckoutCommit
        ? [
            {
              id: "checkout-commit",
              text: t("graph.menu.checkoutCommit"),
              enabled: !branchDisabled && commits.length === 1,
              action: () => onCheckoutCommit(id),
            },
          ]
        : []),
      ...(onCreateBranch
        ? [
            {
              id: "create-branch-here",
              text: t("graph.menu.createBranchHere"),
              enabled: !branchDisabled,
              action: () => onCreateBranch(id),
            },
          ]
        : []),
      ...(onTag
        ? [
            {
              id: "create-tag-here",
              text: t("graph.menu.createTagHere"),
              enabled: !branchDisabled && commits.length === 1,
              action: () => onTag(id),
            },
          ]
        : []),
      ...(onCreateWorktree
        ? [
            {
              id: "create-worktree",
              text: t("graph.menu.createWorktree"),
              items: [
                ...history.refs
                  .filter(
                    (reference) =>
                      reference.target === id &&
                      (reference.kind === "local" ||
                        (reference.kind === "remote" && !reference.name.endsWith("/HEAD"))),
                  )
                  .map((reference) => ({
                    id: `create-worktree:${reference.kind}:${reference.name}`,
                    text: t("worktrees.createFrom", { name: reference.name }),
                    action: () =>
                      onCreateWorktree({ kind: reference.kind as "local" | "remote", name: reference.name }),
                  })),
                {
                  id: "create-worktree-here",
                  text: t("graph.menu.createWorktreeHere"),
                  enabled: commits.length === 1,
                  action: () => onCreateWorktree({ kind: "commit", name: id }),
                },
              ],
            },
          ]
        : []),
      { item: "Separator" as const },
      ...(onCherryPick
        ? [
            {
              id: "cherry-pick",
              text:
                commits.length > 1
                  ? t("graph.menu.cherryPickCount", { count: commits.length })
                  : t("graph.menu.cherryPickCommit"),
              enabled:
                !commitOperationDisabled && commits.length > 0 && commits.every((commit) => commit.parents.length < 2),
              action: () => onCherryPick(commits),
            },
          ]
        : []),
      ...(onRevert
        ? [
            {
              id: "revert-commit",
              text: t("revert.commit"),
              enabled: !commitOperationDisabled && commits.length === 1,
              action: () => onRevert(commits[0]),
            },
          ]
        : []),
      ...(mergeItems
        ? history.refs.filter((reference) => reference.target === id && mergeable(reference)).flatMap(mergeItems)
        : []),
      { item: "Separator" as const },
      ...(onReword
        ? [
            {
              id: "reword-commit",
              text: t("graph.menu.editMessage"),
              enabled: !commitOperationDisabled && commits.length === 1 && onCurrentBranch(id),
              action: () => onReword(id),
            },
          ]
        : []),
      ...(onSquash
        ? [
            {
              id: "squash-commits",
              text:
                commits.length > 1
                  ? t("graph.menu.squashCount", { count: commits.length })
                  : t("graph.menu.squashIntoParent"),
              enabled: !commitOperationDisabled && squashable,
              action: () => onSquash(commits.map((item) => item.id)),
            },
          ]
        : []),
      // Drop, rebase and reset sit one step deeper, under the branch they rewrite.
      ...(rewriteItems.length
        ? [
            {
              id: "rewrite-branch",
              text: t("graph.menu.rewriteBranch", { branch: currentRef?.name ?? "HEAD" }),
              items: rewriteItems,
            },
          ]
        : []),
      { item: "Separator" as const },
      ...(onExplain
        ? [
            {
              id: "explain-commits",
              text:
                commits.length > 1
                  ? t("graph.menu.explainCount", { count: commits.length })
                  : t("graph.menu.explainCommit"),
              enabled: commits.length > 0,
              action: () => onExplain(commits.map((commit) => commit.id)),
            },
          ]
        : []),
      {
        id: "copy-sha",
        text: t("commit.copySha"),
        action: () =>
          void navigator.clipboard.writeText(id).then(
            () => showToast({ text: t("graph.shaCopied") }),
            () => showToast({ text: t("graph.error.copySha"), error: true }),
          ),
      },
      ...(commit
        ? [
            {
              id: "copy-message",
              text: t("graph.menu.copyMessage"),
              action: () =>
                void navigator.clipboard.writeText(commit.subject).then(
                  () => showToast({ text: t("graph.messageCopied") }),
                  () => showToast({ text: t("graph.error.copyMessage"), error: true }),
                ),
            },
          ]
        : []),
      {
        id: "open-github",
        text: t("graph.openOnGithub"),
        enabled: !!github,
        action: () =>
          openLink({
            provider: "github",
            url: `https://github.com/${github}/commit/${id}`,
            instance: "https://github.com/",
          }),
      },
    ];
  }
  function showCommitMenu(id: string, left: number, top: number) {
    const items = commitMenuItems(id);
    if (items) return showMenu(items, left, top, t("graph.error.commitMenu"));
  }
  // A branch label opens the branch's own menu; the commit it points at stays one step away.
  function showRefMenu(reference: GitRef, id: string, left: number, top: number) {
    if (!branchMenuItems || (reference.kind !== "local" && reference.kind !== "remote"))
      return showCommitMenu(id, left, top);
    const commit = commitMenuItems(id);
    return showMenu(
      [
        ...(branchMenuItems(reference.kind, reference.name) ?? []),
        ...(commit
          ? [
              { item: "Separator" as const },
              { id: "commit-actions", text: t("graph.menu.commitActions", { id: id.slice(0, 7) }), items: commit },
            ]
          : []),
      ],
      left,
      top,
      t("graph.error.commitMenu"),
    );
  }
  function showStashMenu(id: string, left: number, top: number) {
    if (!onStashAction) return;
    onSelect(id);
    return showMenu(
      [
        {
          id: "apply-stash",
          text: t("stash.apply"),
          enabled: !stashDisabled,
          action: () => onStashAction(id, "apply"),
        },
        { id: "pop-stash", text: t("stash.pop"), enabled: !stashDisabled, action: () => onStashAction(id, "pop") },
        { item: "Separator" as const },
        {
          id: "delete-stash",
          text: t("stash.delete"),
          enabled: !stashDisabled,
          action: () => onStashAction(id, "drop"),
        },
      ],
      left,
      top,
      t("graph.error.stashMenu"),
    );
  }
  function showColumnMenu(left: number, top: number) {
    return showMenu(
      [
        ...columnMenuItems(
          columns,
          t,
          (id) => setColumns((current) => ({ ...current, [id]: { ...current[id], visible: !current[id].visible } })),
          () => {
            setColumns(readGraphColumns(null));
            setColumnOrder(readGraphColumnOrder(null));
          },
          fit.squeezed,
        ),
        { item: "Separator" as const },
        ...(onToggleAvatars
          ? [
              {
                id: "author-photos",
                text: t("settings.graph.authorAvatars"),
                checked: avatars,
                action: onToggleAvatars,
              },
            ]
          : []),
        {
          id: "time-separators",
          text: t("settings.graph.timeSeparators"),
          checked: timeSeparators,
          action: () => toggleAid("timeSeparators"),
        },
        {
          id: "aid-hover",
          text: t("settings.graph.hoverHighlight"),
          checked: aids.hover,
          action: () => toggleAid("hover"),
        },
        {
          id: "aid-ref-links",
          text: t("settings.graph.refLinks"),
          checked: aids.refLinks,
          action: () => toggleAid("refLinks"),
        },
        {
          id: "aid-fuse-remotes",
          text: t("settings.graph.fuseRemotes"),
          checked: aids.fuseRemotes,
          action: () => toggleAid("fuseRemotes"),
        },
        ...columnMenuExtras,
      ],
      left,
      top,
      t("graph.error.columnMenu"),
    );
  }
  return {
    menuError,
    setMenuError,
    currentRef,
    refDragHandlers,
    showCommitMenu,
    showRefMenu,
    showStashMenu,
    showColumnMenu,
  };
}
