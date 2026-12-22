import { useEffect, useState, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import branchesApi from "../services/api";
import { LogicalPosition } from "@tauri-apps/api/dpi";
import { Menu } from "@tauri-apps/api/menu";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { useI18n } from "@/core/i18n/i18n";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import { showToast } from "@/core/components/feedback/Toasts";
import { LayoutDetails } from "@/core/preferences/LayoutPreferences";
import Skeleton from "@/core/components/feedback/Skeleton";
import { toWindowPoint } from "@/core/utils/zoom";
import { folderName, staleWorktrees, worktreeWips, type Worktree } from "@/core/git/worktrees";
import "@/core/components/dialog/RepositoryDialogs.css";
import "./WorktreeControls.css";
import type { GitRef, WorktreeSource } from "@/core/types/git.types";
import {
  CreateWorktreeDialog,
  LockWorktreeDialog,
  PruneWorktreesDialog,
  RemoveWorktreeDialog,
  lane,
} from "./WorktreeDialogs";

type Prompt =
  | { kind: "create"; source: WorktreeSource | null }
  | { kind: "remove"; worktree: Worktree }
  | { kind: "lock"; worktree: Worktree }
  | { kind: "prune" };

/** The sidebar's WORKTREE section and its dialogs; `create` opens the new worktree dialog from the graph and branch menus. */
export default function useWorktrees({
  repositoryPath,
  refreshRevision,
  refs,
  bare,
  operation,
  busy,
  onBusyChange,
  onRefresh,
  onOpen,
}: {
  repositoryPath: string;
  refreshRevision: number;
  refs: GitRef[];
  bare: boolean;
  operation: { current: boolean };
  busy: boolean;
  onBusyChange: (busy: boolean) => void;
  onRefresh: () => void;
  /** Opens a worktree as a repository, in a new tab or in place of this one. */
  onOpen: (path: string, newTab: boolean) => void;
}) {
  const { t, message } = useI18n();
  const [worktrees, setWorktrees] = useState<Worktree[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    setError("");
    branchesApi
      .worktrees({ path: repositoryPath })
      .then((result) => {
        if (active) setWorktrees(result);
      })
      .catch((cause) => {
        if (active) setError(String(cause));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [repositoryPath, refreshRevision]);
  useEffect(() => {
    setLoading(true);
    setWorktrees([]);
  }, [repositoryPath]);

  const missing = worktrees.filter((worktree) => worktree.prunable);
  const blocked = busy || bare;
  const open = (prompt: Prompt) => {
    if (!operation.current) setPrompt(prompt);
  };
  const copyPath = (path: string) =>
    void navigator.clipboard.writeText(path).then(
      () => showToast({ text: t("worktrees.pathCopied") }),
      () => showToast({ text: t("worktrees.error.copyPath"), error: true }),
    );
  const unlock = async (worktree: Worktree) => {
    if (operation.current) return;
    operation.current = true;
    onBusyChange(true);
    try {
      await branchesApi.lockWorktree({ path: repositoryPath, worktree: worktree.path, lock: false, reason: "" });
      showToast({ text: t("worktrees.unlocked", { name: folderName(worktree.path) }) });
    } catch (cause) {
      showToast({ text: String(cause), error: true });
    } finally {
      operation.current = false;
      onBusyChange(false);
      onRefresh();
    }
  };
  const showMenu = (event: MouseEvent, worktree: Worktree) => {
    event.preventDefault();
    setMenuFor(worktree.path);
    const usable = !worktree.prunable && !worktree.bare;
    void Menu.new({
      items: [
        {
          id: "worktree-open",
          text: t("worktrees.open"),
          enabled: usable && !worktree.current,
          action: () => onOpen(worktree.path, false),
        },
        {
          id: "worktree-open-tab",
          text: t("worktrees.openInNewTab"),
          enabled: usable && !worktree.current,
          action: () => onOpen(worktree.path, true),
        },
        { item: "Separator" as const },
        {
          id: "worktree-reveal",
          text: t("file.revealInFinder"),
          enabled: !worktree.prunable,
          action: () =>
            void revealItemInDir(worktree.path).catch((cause) => showToast({ text: String(cause), error: true })),
        },
        { id: "worktree-copy-path", text: t("worktrees.copyPath"), action: () => copyPath(worktree.path) },
        { item: "Separator" as const },
        ...(worktree.prunable && worktree.locked === null
          ? [
              {
                id: "worktree-prune",
                text: t("worktrees.pruneMenu"),
                enabled: !blocked,
                action: () => open({ kind: "prune" }),
              },
            ]
          : []),
        worktree.locked !== null
          ? { id: "worktree-unlock", text: t("worktrees.unlock"), enabled: !busy, action: () => void unlock(worktree) }
          : {
              id: "worktree-lock",
              text: t("worktrees.lockMenu"),
              enabled: !busy && !worktree.main,
              action: () => open({ kind: "lock", worktree }),
            },
        {
          id: "worktree-remove",
          text: worktree.main
            ? t("worktrees.cannotRemoveMain")
            : worktree.current
              ? t("worktrees.cannotRemoveCurrent")
              : worktree.locked !== null
                ? t("worktrees.unlockToRemove")
                : t("worktrees.removeMenu"),
          enabled: !blocked && !worktree.main && !worktree.current && worktree.locked === null && !worktree.prunable,
          action: () => open({ kind: "remove", worktree }),
        },
      ],
    })
      .then((menu) => menu.popup(new LogicalPosition(...toWindowPoint(event.clientX, event.clientY))))
      .catch((cause) => showToast({ text: String(cause), error: true }))
      .finally(() => setMenuFor(null));
  };

  const row = (worktree: Worktree) => {
    const name = folderName(worktree.path);
    const state = [
      worktree.current ? t("worktrees.state.current") : "",
      worktree.changes ? t("worktrees.state.changes", { count: worktree.changes }) : "",
      worktree.locked !== null
        ? worktree.locked
          ? t("worktrees.state.lockedReason", { reason: worktree.locked })
          : t("worktrees.state.locked")
        : "",
      worktree.prunable ? t("worktrees.state.missing") : "",
    ].filter(Boolean);
    const title = [worktree.path, ...state].join("\n");
    const openable = !worktree.current && !worktree.prunable && !worktree.bare;
    return (
      <div
        key={worktree.path}
        className={`reference-row worktree-row${worktree.current ? " sidebar-selected" : ""}${worktree.prunable ? " is-stale" : ""}${menuFor === worktree.path ? " is-menu" : ""}`}
        style={{ "--lane": worktree.branch ? lane(worktree.branch) : "var(--muted)" } as CSSProperties}
        onContextMenu={(event) => showMenu(event, worktree)}
      >
        <button
          className="sidebar-row"
          title={title}
          onDoubleClick={() => {
            if (openable) onOpen(worktree.path, false);
          }}
          onClick={() => {
            if (worktree.prunable && worktree.locked === null && !blocked) open({ kind: "prune" });
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && openable) {
              event.preventDefault();
              onOpen(worktree.path, event.metaKey || event.ctrlKey);
            }
            if (
              (event.key === "Delete" || event.key === "Backspace") &&
              !blocked &&
              !worktree.main &&
              !worktree.current &&
              worktree.locked === null &&
              !worktree.prunable
            ) {
              event.preventDefault();
              open({ kind: "remove", worktree });
            }
          }}
        >
          <Icon name="folder-git-2" size={14} />
          {worktree.branch ? (
            <span className="worktree-name">{worktree.branch}</span>
          ) : (
            <span className="worktree-name is-detached">
              HEAD <code>{worktree.head.slice(0, 7)}</code>
            </span>
          )}
          <span className="worktree-folder">{worktree.main ? t("worktrees.main") : name}</span>
          <span className="worktree-meta">
            {!!worktree.changes && (
              <span className="worktree-changes" aria-label={t("worktrees.state.changes", { count: worktree.changes })}>
                {worktree.changes}
              </span>
            )}
            {worktree.locked !== null && (
              <span aria-label={t("worktrees.state.locked")}>
                <Icon name="lock" size={12} />
              </span>
            )}
            {worktree.prunable && (
              <span className="worktree-warning" aria-label={t("worktrees.state.missing")}>
                <Icon name="triangle-alert" size={12} />
              </span>
            )}
            {worktree.current && <Icon name="check" size={12} />}
          </span>
        </button>
        {openable && (
          <span className="worktree-actions">
            <button
              className="icon-button"
              aria-label={t("worktrees.openNamed", { name })}
              title={t("worktrees.open")}
              onClick={() => onOpen(worktree.path, false)}
            >
              <Icon name="arrow-right" size={13} />
            </button>
            <button
              className="icon-button"
              aria-label={t("worktrees.openInNewTabNamed", { name })}
              title={t("worktrees.openInNewTab")}
              onClick={() => onOpen(worktree.path, true)}
            >
              <Icon name="square-arrow-out-up-right" size={12} />
            </button>
            <button
              className="icon-button"
              aria-label={t("worktrees.copyPath")}
              title={t("worktrees.copyPath")}
              onClick={() => copyPath(worktree.path)}
            >
              <Icon name="copy" size={12} />
            </button>
          </span>
        )}
      </div>
    );
  };

  const sidebar: ReactNode = (
    <LayoutDetails section="refs:worktrees" className="reference-section worktree-section">
      <summary>
        <Icon name="chevron-down" size={12} />
        {t("sidebar.worktreesHeading")} <span className="worktree-count">{worktrees.length || ""}</span>
        <span className="worktree-heading-actions">
          {missing.length > 0 && (
            <button
              type="button"
              className="icon-button"
              disabled={blocked || !staleWorktrees(worktrees).length}
              aria-label={t("worktrees.prune.button", { count: missing.length })}
              title={t("worktrees.prune.button", { count: missing.length })}
              onClick={(event) => {
                event.preventDefault();
                open({ kind: "prune" });
              }}
            >
              <Icon name="eraser" size={13} />
            </button>
          )}
          <button
            type="button"
            className="icon-button"
            disabled={blocked}
            aria-label={t("worktrees.create.title")}
            title={t("worktrees.create.title")}
            onClick={(event) => {
              event.preventDefault();
              open({ kind: "create", source: null });
            }}
          >
            <Icon name="plus" size={14} />
          </button>
        </span>
      </summary>
      {loading && <Skeleton rows={1} label={t("worktrees.loading")} />}
      {error ? (
        <p className="sidebar-empty" role="alert">
          {message(error)}
        </p>
      ) : (
        worktrees.map(row)
      )}
    </LayoutDetails>
  );

  const props = { repositoryPath, busy, operation, onBusyChange, onRefresh, onClose: () => setPrompt(null) };
  const dialogs: ReactNode =
    prompt?.kind === "create" ? (
      <CreateWorktreeDialog
        {...props}
        source={prompt.source}
        refs={refs}
        worktrees={worktrees}
        onCreated={(path, newTab) => {
          if (newTab !== null) onOpen(path, newTab);
        }}
      />
    ) : prompt?.kind === "remove" ? (
      <RemoveWorktreeDialog {...props} worktree={prompt.worktree} />
    ) : prompt?.kind === "lock" ? (
      <LockWorktreeDialog {...props} worktree={prompt.worktree} />
    ) : prompt?.kind === "prune" ? (
      <PruneWorktreesDialog {...props} worktrees={worktrees} />
    ) : null;

  return {
    worktrees,
    sidebar,
    dialogs,
    wips: worktreeWips(worktrees),
    create: (source: WorktreeSource | null) => {
      if (!blocked) open({ kind: "create", source });
    },
    disabled: blocked,
  };
}
