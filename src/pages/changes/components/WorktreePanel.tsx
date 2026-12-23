import { FileViewControls, useFileView } from "@/core/preferences/FileViewPreferences";
import { useI18n } from "@/core/i18n/i18n";
import Skeleton from "@/core/components/feedback/Skeleton";
import { showToast } from "@/core/components/feedback/Toasts";
import { useEffect, useId, useRef, useState, type Dispatch, type SetStateAction, type CSSProperties } from "react";
import changesApi from "../services/api";
import { selectFiles, reconcileSelection, type WorktreeChanges, type FileSelection } from "@/core/git/worktree";
import { ignoresShortcuts, nextItemIndex } from "@/core/utils/keyboard";
import CommitForm from "./CommitForm";
import ResizeHandle from "@/core/components/layout/ResizeHandle";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import { Tooltip } from "@/core/components/feedback/Tooltip";
import { requestUndo } from "@/core/components/undo/UndoControls";
import { fileActionErrors, runFileAction, type FileAction } from "../utils/file-actions";
import type { FileRequest } from "./FileEditor";
import useFileMotion from "../hooks/use-file-motion";
import IgnoreDialog from "./IgnoreDialog";
import "./WorktreePanel.css";
import { useLayoutSection, useLayoutValue } from "@/core/preferences/LayoutPreferences";
import { proportionalSplit } from "@/core/preferences/repository-layout";
import type { CheckedCommit, ComposedCommit } from "../types/changes.types";
import { reviewPaths } from "../utils/checklist";
import { FileGroup, type Group, type Selection } from "./WorktreeFileGroup";

export default function WorktreePanel({
  onFileAction,
  filesDisabled = false,
  filesDisabledReason,
  onFileHistory,
  repositoryPath,
  refreshRevision,
  onRefresh,
  selection,
  setSelection,
  branch,
  onChanges,
  operation,
  externalBusy,
  onBusyChange,
  head,
  onStash,
  onCommitMessage,
}: {
  onCommitMessage?: (summary: string) => void;
  onFileAction?: (action: FileRequest["action"], path?: string) => void;
  filesDisabled?: boolean;
  filesDisabledReason?: string;
  repositoryPath: string;
  refreshRevision: number;
  onRefresh: () => void;
  selection: Selection | null;
  setSelection: Dispatch<SetStateAction<Selection | null>>;
  branch: string;
  onChanges: (changes: WorktreeChanges) => void;
  operation: { current: boolean };
  externalBusy: boolean;
  onBusyChange: (busy: boolean) => void;
  onFileHistory?: (file: FileSelection, view: "history" | "blame") => void;
  head: string | null;
  onStash: (paths: string[]) => void;
}) {
  const { t, message } = useI18n();
  const [stashMenu, setStashMenu] = useState<{
    x: number;
    y: number;
    paths: string[];
    trigger: HTMLButtonElement;
  } | null>(null);
  const stashMenuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!stashMenu) return;
    stashMenuRef.current?.querySelector<HTMLButtonElement>("button")?.focus();
    const close = (event: PointerEvent) => {
      if (!stashMenuRef.current?.contains(event.target as Node)) setStashMenu(null);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [stashMenu]);
  const [snapshot, setSnapshot] = useState<{ path: string; changes: WorktreeChanges } | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const { tree, descending } = useFileView();
  const [mutating, setMutating] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [actionError, setActionError] = useState("");
  // The files to discard, or "all" for the whole working directory.
  const [discardTarget, setDiscardTarget] = useState<string[] | "all" | null>(null);
  const [ignoring, setIgnoring] = useState<string[] | null>(null);
  const discardDialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (discardTarget) discardDialog.current?.showModal();
    else discardDialog.current?.close();
  }, [discardTarget]);
  const [composerSize, setComposerSize] = useLayoutValue("composerSize");
  const [descriptionOpen] = useLayoutSection("commit:description", false);
  const [listSplit, setListSplit] = useLayoutValue("listSplit");
  const resizing = useRef<{ y: number; first: number; total: number } | null>(null);
  const resizeTo = (value: number) => setListSplit(Math.max(20, Math.min(80, value)));
  const request = useRef(0);
  const panel = useRef<HTMLElement>(null);
  const changes = snapshot?.path === repositoryPath ? snapshot.changes : null;
  const prepareMotion = useFileMotion(panel, changes);
  useEffect(() => {
    if (changes) onChanges(changes);
  }, [changes, onChanges]);

  useEffect(() => {
    if (operation.current) return;
    let active = true;
    const id = ++request.current;
    setBusy(true);
    setError("");
    changesApi
      .changes({ path: repositoryPath })
      .then((result) => {
        if (!active || id !== request.current) return;
        setSnapshot({ path: repositoryPath, changes: result });
        setSelection((current) => reconcileSelection(current, result));
      })
      .catch((cause) => {
        if (active && id === request.current) setError(String(cause));
      })
      .finally(() => {
        if (active && id === request.current) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, [repositoryPath, refreshRevision]);

  async function act(paths: string[] | null, group: Group, folder?: string) {
    if (group === "conflicts" || operation.current || busy || !changes || changes.bare || error) return;
    operation.current = true;
    onBusyChange(true);
    ++request.current;
    setMutating(true);
    setActionError("");
    try {
      const result = await changesApi.stage({
        path: repositoryPath,
        paths,
        action: group === "staged" ? "unstage" : "stage",
      });
      prepareMotion(paths ?? changes[group].map((file) => file.path), group, folder);
      setSnapshot({ path: repositoryPath, changes: result });
      setSelection((current) => reconcileSelection(current, result, true));
      showToast({ text: group === "staged" ? "changes.unstageCompleted" : "changes.stageCompleted" });
    } catch (cause) {
      setActionError(String(cause));
    } finally {
      operation.current = false;
      onBusyChange(false);
      setMutating(false);
      onRefresh();
    }
  }

  async function discard() {
    if (operation.current || busy || !changes || error || !discardTarget) return;
    const all = discardTarget === "all";
    operation.current = true;
    onBusyChange(true);
    ++request.current;
    setMutating(true);
    setActionError("");
    try {
      const result = await (discardTarget === "all"
        ? changesApi.discardAll({ path: repositoryPath })
        : changesApi.discardFiles({ path: repositoryPath, paths: discardTarget }));
      setSnapshot({ path: repositoryPath, changes: result });
      setSelection((current) => (all ? null : reconcileSelection(current, result)));
      showToast({
        text: t("changes.discarded"),
        action: { label: "undo.undo", run: () => requestUndo(repositoryPath, all ? "discard" : "discard-files") },
      });
    } catch (cause) {
      setActionError(String(cause));
    } finally {
      operation.current = false;
      onBusyChange(false);
      setMutating(false);
      setDiscardTarget(null);
      onRefresh();
    }
  }

  // Ignoring and untracking change .gitignore or the index, so both reload the file list like staging does.
  async function updateIndex(update: () => Promise<WorktreeChanges>, done: string) {
    if (operation.current || busy || !changes || changes.bare || error)
      throw new Error("files.disabled.waitForRefresh");
    operation.current = true;
    onBusyChange(true);
    ++request.current;
    setMutating(true);
    setActionError("");
    try {
      const result = await update();
      setSnapshot({ path: repositoryPath, changes: result });
      setSelection((current) => reconcileSelection(current, result));
      showToast({ text: done });
    } finally {
      operation.current = false;
      onBusyChange(false);
      setMutating(false);
      onRefresh();
    }
  }

  async function createCommit(
    summary: string,
    description: string,
    amendHead: string | null,
    stageAll: boolean,
    skipHooks: boolean,
    checked: CheckedCommit | null,
  ) {
    if (operation.current || busy || error || !changes) throw new Error("files.disabled.waitForRefresh");
    operation.current = true;
    onBusyChange(true);
    ++request.current;
    setCommitting(true);
    setActionError("");
    try {
      let snapshot = checked?.snapshot ?? null;
      if (stageAll) await changesApi.stage({ path: repositoryPath, paths: null, action: "stage" });
      if (stageAll && checked) {
        const staged = await changesApi.commitCheck({ path: repositoryPath, amendHead, stageAll: false });
        if (reviewPaths(staged.files).some((path) => !checked.confirmed.includes(path)))
          throw new Error("commit.error.changedSinceCheck");
        snapshot = staged.snapshot;
      }
      const result = await changesApi.commit({
        path: repositoryPath,
        summary,
        description,
        amendHead,
        skipHooks,
        snapshot,
      });
      setSelection(null);
      showToast({
        text: t("commit.created", { id: result.id.slice(0, 8) }),
        action: amendHead ? undefined : { label: "commit.undo", run: () => requestUndo(repositoryPath, "commit") },
      });
    } finally {
      operation.current = false;
      onBusyChange(false);
      setCommitting(false);
      onRefresh();
    }
  }

  async function createComposedCommits(commits: ComposedCommit[], expectedHead: string | null, skipHooks: boolean) {
    if (operation.current || busy || error || !changes) throw new Error("files.disabled.waitForRefresh");
    operation.current = true;
    onBusyChange(true);
    ++request.current;
    setCommitting(true);
    setActionError("");
    try {
      const result = await changesApi.createComposedCommits({ path: repositoryPath, commits, expectedHead, skipHooks });
      setSelection(null);
      if (result.commits.length)
        showToast({
          text: t("commitComposer.created", { count: result.commits.length }),
          action: { label: "undo.undo", run: () => requestUndo(repositoryPath, "compose") },
        });
      return result;
    } finally {
      operation.current = false;
      onBusyChange(false);
      setCommitting(false);
      onRefresh();
    }
  }

  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.repeat ||
        ignoresShortcuts(event.target) ||
        event.altKey ||
        !panel.current?.offsetParent
      )
        return;
      const key = event.key.toLowerCase();
      if (key !== "s" && key !== "u") return;
      const all = (event.metaKey || event.ctrlKey) && event.shiftKey;
      if (!all && (event.metaKey || event.ctrlKey || event.shiftKey)) return;
      const group = key === "s" ? "unstaged" : "staged";
      if (!all && selection?.group !== group) return;
      event.preventDefault();
      if (changes?.[group].length) void act(all ? null : (selection!.paths ?? [selection!.path]), group);
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, [selection, changes, busy, error, mutating]);

  useEffect(() => {
    if (!selection) return;
    const row = Array.from(panel.current?.querySelectorAll<HTMLButtonElement>(".changed-file") ?? []).find(
      (element) => element.dataset.fileGroup === selection.group && element.dataset.filePath === selection.path,
    );
    let parent = row?.parentElement;
    while (parent && parent !== panel.current) {
      if (parent instanceof HTMLDetailsElement) parent.open = true;
      parent = parent.parentElement;
    }
  }, [selection, tree, changes]);

  async function fileAction(action: FileAction) {
    if (!stashMenu) return;
    const menu = stashMenu;
    setStashMenu(null);
    menu.trigger.focus();
    setActionError("");
    try {
      await runFileAction(repositoryPath, menu.paths, action);
      if (action === "copy") showToast({ text: t("file.pathCopied") });
    } catch (cause) {
      setActionError(`${t(fileActionErrors[action])}: ${String(cause)}`);
    }
  }
  const indexDisabled = busy || mutating || committing || externalBusy || !!error;
  const menuGroup = stashMenu?.trigger.dataset.fileGroup as Group | undefined;
  // Only paths in the index can stop being tracked: not new untracked files, nor already staged deletions.
  const menuTracked =
    stashMenu && changes && menuGroup && menuGroup !== "conflicts"
      ? stashMenu.paths.filter((path) =>
          changes[menuGroup].some(
            (file) => file.path === path && file.status !== (menuGroup === "staged" ? "deleted" : "untracked"),
          ),
        )
      : [];
  // Deleted files have nothing on disk to open.
  const menuMissing =
    !!stashMenu &&
    !!changes &&
    stashMenu.paths.every((path) =>
      [...changes.staged, ...changes.unstaged].some((file) => file.path === path && file.status === "deleted"),
    );
  const fileEditButton = (action: FileRequest["action"], label: string) =>
    stashMenu && (
      <button
        role="menuitem"
        className={action === "delete" ? "file-delete-action" : undefined}
        disabled={filesDisabled || !onFileAction || (action !== "create" && stashMenu.paths.length !== 1)}
        title={
          filesDisabled
            ? filesDisabledReason
            : action !== "create" && stashMenu.paths.length !== 1
              ? t("changes.selectSingleFile")
              : undefined
        }
        onClick={() => {
          stashMenu.trigger.focus();
          onFileAction?.(action, stashMenu.trigger.dataset.filePath!);
          setStashMenu(null);
        }}
      >
        {t(label)}
      </button>
    );
  const total = changes
    ? new Set([...changes.staged, ...changes.unstaged, ...changes.conflicts].map((file) => file.path)).size
    : 0;
  // Named files make the discard concrete; new files are called out because they leave the disk.
  const discarded = changes
    ? [
        ...new Map(
          [...changes.staged, ...changes.unstaged]
            .filter((file) => discardTarget === "all" || discardTarget?.includes(file.path))
            .map((file) => [file.path, file]),
        ).values(),
      ]
    : [];
  const conflict = !!changes?.conflicts.length;
  const split =
    listSplit ??
    (changes ? proportionalSplit((conflict ? changes.conflicts : changes.unstaged).length, changes.staged.length) : 50);
  const panelId = useId();

  return (
    <aside
      ref={panel}
      style={{ "--composer-size": `${composerSize}%` } as CSSProperties}
      className={`changes-panel ${conflict ? "has-conflicts" : ""}`}
      tabIndex={-1}
      aria-label={t("changes.local")}
      aria-busy={busy || mutating || committing || externalBusy}
      onContextMenu={(event) => {
        const row = event.target instanceof Element ? event.target.closest<HTMLButtonElement>(".changed-file") : null;
        if (!row) return;
        event.preventDefault();
        const group = row.dataset.fileGroup as Group,
          path = row.dataset.filePath!;
        const picked = selection?.group === group ? (selection.paths ?? [selection.path]) : [];
        const paths = picked.includes(path) ? picked : [path];
        if (!picked.includes(path)) setSelection({ group, path, paths: [path] });
        setStashMenu({
          x: Math.max(8, Math.min(event.clientX, window.innerWidth - 240)),
          y: Math.max(8, Math.min(event.clientY, window.innerHeight - 420)),
          paths,
          trigger: row,
        });
      }}
      onKeyDown={(event) => {
        if (ignoresShortcuts(event.target) || event.altKey) return;
        if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
          const row = event.target instanceof Element ? event.target.closest<HTMLButtonElement>(".changed-file") : null;
          if (row) {
            event.preventDefault();
            const bounds = row.getBoundingClientRect();
            row.dispatchEvent(
              new MouseEvent("contextmenu", {
                bubbles: true,
                cancelable: true,
                clientX: bounds.left,
                clientY: bounds.bottom,
              }),
            );
          }
          return;
        }
        const key = event.key.toLowerCase();
        const summary = event.target instanceof Element ? event.target.closest("summary") : null;
        // The folder action lives inside the summary: its own keys must not collapse the folder.
        if (
          summary &&
          !(event.target instanceof Element && event.target.closest(".folder-stage-action")) &&
          ["arrowleft", "arrowright", "h", "l"].includes(key) &&
          !event.metaKey &&
          !event.ctrlKey
        ) {
          event.preventDefault();
          event.stopPropagation();
          const folder = summary.parentElement as HTMLDetailsElement;
          if (key === "arrowright" || key === "l") {
            if (!folder.open) folder.open = true;
            else folder.querySelector<HTMLElement>("ul summary, ul .changed-file")?.focus();
          } else if (folder.open) folder.open = false;
          else folder.parentElement?.closest("details")?.querySelector("summary")?.focus();
          return;
        }
        const first = key === "home" || (event.metaKey && key === "arrowup");
        const last = key === "end" || (event.metaKey && key === "arrowdown");
        if (!["arrowup", "arrowdown", "j", "k"].includes(key) && !first && !last) return;
        if ((event.ctrlKey || event.metaKey) && !first && !last) return;
        const rows = Array.from(panel.current!.querySelectorAll<HTMLButtonElement>(".changed-file")).filter(
          (row) => row.offsetParent !== null,
        );
        if (!rows.length) return;
        event.preventDefault();
        event.stopPropagation();
        const current = rows.findIndex(
          (row) =>
            row === document.activeElement ||
            (row.dataset.filePath === selection?.path && row.dataset.fileGroup === selection?.group),
        );
        const next = first
          ? 0
          : last
            ? rows.length - 1
            : nextItemIndex(current, rows.length, key === "arrowup" || key === "k");
        const row = rows[next];
        const group = row.dataset.fileGroup as Group;
        setSelection(
          selectFiles(
            selection,
            { group, path: row.dataset.filePath! },
            rows.filter((item) => item.dataset.fileGroup === group).map((item) => item.dataset.filePath!),
            false,
            event.shiftKey,
          ),
        );
        row.focus({ preventScroll: true });
        row.scrollIntoView({ block: "nearest" });
      }}
    >
      {stashMenu && (
        <div
          ref={stashMenuRef}
          className="file-stash-menu"
          role="menu"
          aria-label={t("file.actions")}
          style={{ left: stashMenu.x, top: stashMenu.y }}
          onKeyDown={(event) => {
            event.stopPropagation();
            if (event.key === "Escape" || event.key === "Tab") {
              event.preventDefault();
              stashMenu.trigger.focus();
              setStashMenu(null);
            }
            if (["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) {
              event.preventDefault();
              const buttons = Array.from(
                event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"),
              );
              const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
              const next =
                event.key === "Home"
                  ? 0
                  : event.key === "End"
                    ? buttons.length - 1
                    : nextItemIndex(current, buttons.length, event.key === "ArrowUp");
              buttons[next]?.focus();
            }
          }}
        >
          {onFileHistory && (
            <>
              {(
                [
                  ["history", "file.history"],
                  ["blame", "file.blame"],
                ] as const
              ).map(([view, label]) => (
                <button
                  key={view}
                  role="menuitem"
                  onClick={() => {
                    const path = stashMenu.trigger.dataset.filePath!;
                    onFileHistory({ path, group: stashMenu.trigger.dataset.fileGroup as Group }, view);
                    setStashMenu(null);
                  }}
                >
                  {t(label)}
                </button>
              ))}
              <hr className="file-menu-separator" />
            </>
          )}
          {fileEditButton("edit", "fileEditor.editFile")}
          {fileEditButton("create", "fileEditor.createFile")}
          <hr className="file-menu-separator" />
          <button
            role="menuitem"
            disabled={menuMissing}
            title={menuMissing ? t("file.openDeletedHint") : undefined}
            onClick={() => void fileAction("editor")}
          >
            {t("file.openInExternalEditor")}
          </button>
          <button
            role="menuitem"
            disabled={menuMissing}
            title={menuMissing ? t("file.openDeletedHint") : undefined}
            onClick={() => void fileAction("default")}
          >
            {t("file.openWithDefaultApp")}
          </button>
          <button role="menuitem" onClick={() => void fileAction("reveal")}>
            {t("file.revealInFinder")}
          </button>
          <button role="menuitem" onClick={() => void fileAction("copy")}>
            {t("file.copyFullPath")}
          </button>
          <hr className="file-menu-separator" />
          <button
            role="menuitem"
            disabled={
              busy ||
              mutating ||
              committing ||
              externalBusy ||
              conflict ||
              stashMenu.trigger.dataset.fileGroup === "conflicts"
            }
            onClick={() => {
              onStash(stashMenu.paths);
              setStashMenu(null);
            }}
          >
            {t("changes.stashSelected", { count: stashMenu.paths.length })}
          </button>
          <button
            role="menuitem"
            disabled={indexDisabled || menuGroup === "conflicts"}
            title={t("file.ignoreHint")}
            onClick={() => {
              const paths = stashMenu.paths;
              stashMenu.trigger.focus();
              setStashMenu(null);
              setIgnoring(paths);
            }}
          >
            {t("file.ignore")}
          </button>
          <button
            role="menuitem"
            disabled={indexDisabled || !menuTracked.length}
            title={t(menuTracked.length ? "file.stopTrackingHint" : "file.stopTrackingUnavailable")}
            onClick={() => {
              stashMenu.trigger.focus();
              setStashMenu(null);
              updateIndex(
                () => changesApi.untrack({ path: repositoryPath, paths: menuTracked }),
                "file.stopTrackingDone",
              ).catch((cause) => setActionError(String(cause)));
            }}
          >
            {t("file.stopTracking")}
          </button>
          <hr className="file-menu-separator" />
          <button
            role="menuitem"
            className="file-delete-action"
            disabled={indexDisabled || conflict || menuGroup === "conflicts"}
            onClick={() => {
              const paths = stashMenu.paths;
              stashMenu.trigger.focus();
              setStashMenu(null);
              setDiscardTarget(paths);
            }}
          >
            {t("changes.discardFiles", { count: stashMenu.paths.length })}
          </button>
          {fileEditButton("delete", "file.delete")}
        </div>
      )}
      {!changes?.bare && (
        <div className="file-list-toolbar">
          <h2 className="file-list-title">
            {t("changes.title")}
            {total > 0 && <span className="file-count">{total}</span>}
          </h2>
          <Tooltip
            label={filesDisabled ? (filesDisabledReason ?? t("fileEditor.createFile")) : t("fileEditor.createFile")}
          >
            <button
              className="icon-button new-file-trigger"
              disabled={filesDisabled || !onFileAction}
              aria-label={t("fileEditor.createFile")}
              onClick={() => onFileAction?.("create")}
            >
              <Icon name="file-plus" size={14} />
            </button>
          </Tooltip>
          {selection && selection.group !== "conflicts" && (
            <Tooltip label={t("changes.stashSelected", { count: selection.paths?.length ?? 1 })}>
              <button
                className="icon-button stash-selected"
                disabled={busy || mutating || committing || externalBusy || conflict || !!error}
                onClick={() => onStash(selection.paths ?? [selection.path])}
                aria-label={t("changes.stashSelected", { count: selection.paths?.length ?? 1 })}
              >
                <Icon name="archive" size={14} />
              </button>
            </Tooltip>
          )}
          <Tooltip label={t("changes.discardAll")}>
            <button
              className="icon-button discard-all-trigger"
              disabled={busy || mutating || committing || externalBusy || conflict || !!error || total === 0}
              onClick={() => setDiscardTarget("all")}
              aria-label={t("changes.discardAll")}
            >
              <Icon name="trash-2" size={14} />
            </button>
          </Tooltip>
          <FileViewControls />
        </div>
      )}
      <dialog
        ref={discardDialog}
        className="discard-hunk-dialog"
        aria-labelledby={`${panelId}-discard-all-title`}
        onCancel={(event) => {
          event.preventDefault();
          if (!mutating) setDiscardTarget(null);
        }}
      >
        <header className="dialog-header">
          <span className="dialog-glyph">
            <Icon name="trash-2" size={14} />
          </span>
          <h2 id={`${panelId}-discard-all-title`}>
            {discardTarget === "all"
              ? t("changes.discardAllTitle")
              : t("changes.discardFilesTitle", { count: discarded.length })}
          </h2>
        </header>
        <p>
          {discardTarget === "all"
            ? t("changes.discardAllDescription", { count: total })
            : t("changes.discardFilesDescription", { count: discarded.length })}
        </p>
        <ul className="discard-all-files">
          {discarded.slice(0, 8).map((file) => (
            <li key={file.path}>
              <span>{file.path}</span>
              {file.status === "untracked" && <small>{t("changes.discardAllNewFile")}</small>}
            </li>
          ))}
          {discarded.length > 8 && (
            <li className="discard-all-more">{t("push.rejected.more", { count: discarded.length - 8 })}</li>
          )}
        </ul>
        <p className="discard-all-undo">{t("changes.discardAllUndoHint")}</p>
        <footer>
          <button autoFocus disabled={mutating} onClick={() => setDiscardTarget(null)}>
            {t("common.cancel")}
          </button>
          <button className="discard-hunk" disabled={mutating || externalBusy} onClick={() => void discard()}>
            {mutating
              ? t("operation.inProgress")
              : t(discardTarget === "all" ? "changes.discardAllShort" : "changes.discardFilesShort")}
          </button>
        </footer>
      </dialog>
      {ignoring && (
        <IgnoreDialog
          paths={ignoring}
          busy={mutating}
          onClose={() => setIgnoring(null)}
          onIgnore={(patterns, untrack) =>
            updateIndex(
              () => changesApi.ignore({ path: repositoryPath, patterns, untrack }),
              untrack ? "ignore.doneAndUntracked" : "ignore.done",
            )
          }
        />
      )}
      {error && (
        <div className="error changes-error" role="alert">
          <strong>{changes ? t("changes.fileListOutOfDate") : t("changes.error.readFailed")}</strong>
          <p>{message(error)}</p>
        </div>
      )}
      {actionError && (
        <div className="error changes-error" role="alert">
          <strong>{t("common.operationFailed")}</strong>
          <p>{message(actionError)}</p>
        </div>
      )}
      {changes?.bare ? (
        <p className="files-empty files-message">{t("changes.bareRepositoryHint")}</p>
      ) : changes ? (
        <>
          {total === 0 ? (
            <div className="changes-empty" role="status">
              <Icon name="circle-check" size={28} />
              <strong>{t("changes.noChanges")}</strong>
              <span>{branch ? t("changes.allCommittedOnBranch", { branch }) : t("changes.allCommitted")}</span>
            </div>
          ) : (
            <div
              className={`file-groups${resizing.current ? " resizing" : ""}`}
              style={{ "--changes-split": split, "--staged-split": 100 - split } as CSSProperties}
            >
              {conflict && (
                <FileGroup
                  key="conflicts"
                  group="conflicts"
                  title={t("changes.conflictedFiles")}
                  files={changes.conflicts}
                  tree={tree}
                  descending={descending}
                  defaultOpen
                  selection={selection}
                  onSelect={setSelection}
                  disabled
                  onAction={act}
                />
              )}
              {!conflict && (
                <FileGroup
                  key="unstaged-normal"
                  group="unstaged"
                  title={t("changes.group.unstaged")}
                  files={changes.unstaged}
                  tree={tree}
                  descending={descending}
                  defaultOpen
                  selection={selection}
                  onSelect={setSelection}
                  disabled={busy || mutating || committing || externalBusy || !!error}
                  onAction={act}
                />
              )}
              <div
                className="changes-resizer"
                role="separator"
                aria-label={t("layout.changeListSizes")}
                aria-orientation="horizontal"
                aria-valuemin={20}
                aria-valuemax={80}
                aria-valuenow={Math.round(split)}
                aria-valuetext={t("changes.sizeAnnouncement", {
                  unstaged: Math.round(split),
                  staged: 100 - Math.round(split),
                })}
                tabIndex={0}
                title={t("changes.resizeListsHint")}
                onDoubleClick={() => setListSplit(null)}
                onPointerDown={(event) => {
                  if (event.button !== 0) return;
                  const first = event.currentTarget.previousElementSibling!.getBoundingClientRect();
                  const second = event.currentTarget.nextElementSibling!.getBoundingClientRect();
                  resizing.current = { y: event.clientY, first: first.height, total: first.height + second.height };
                  event.currentTarget.setPointerCapture(event.pointerId);
                  event.currentTarget.focus();
                }}
                onPointerMove={(event) => {
                  if (resizing.current)
                    resizeTo(
                      ((resizing.current.first + event.clientY - resizing.current.y) / resizing.current.total) * 100,
                    );
                }}
                onPointerUp={(event) => event.currentTarget.releasePointerCapture(event.pointerId)}
                onLostPointerCapture={() => {
                  resizing.current = null;
                }}
                onKeyDown={(event) => {
                  if (!["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return;
                  event.preventDefault();
                  event.stopPropagation();
                  resizeTo(
                    event.key === "Home" ? 20 : event.key === "End" ? 80 : split + (event.key === "ArrowUp" ? -5 : 5),
                  );
                }}
              />
              <FileGroup
                key={`staged-${conflict}`}
                group="staged"
                title={conflict ? t("changes.resolvedStaged") : t("changes.group.staged")}
                files={changes.staged}
                tree={tree}
                descending={descending}
                defaultOpen
                selection={selection}
                onSelect={setSelection}
                disabled={busy || mutating || committing || externalBusy || !!error}
                onAction={act}
              />
              {conflict && changes.unstaged.length > 0 && (
                <FileGroup
                  key="unstaged-other"
                  group="unstaged"
                  title={t("changes.otherUnstaged")}
                  files={changes.unstaged}
                  tree={tree}
                  descending={descending}
                  defaultOpen={false}
                  selection={selection}
                  onSelect={setSelection}
                  disabled={busy || mutating || committing || externalBusy || !!error}
                  onAction={act}
                />
              )}
            </div>
          )}
        </>
      ) : busy ? (
        <Skeleton rows={5} label={t("changes.loading")} />
      ) : (
        <p className="files-empty files-message">{t("changes.refreshToRetry")}</p>
      )}
      {!changes?.bare && (
        <ResizeHandle
          className="commit-composer-resizer"
          hidden={!descriptionOpen}
          label={t("layout.commitAndStashPanelHeight")}
          orientation="horizontal"
          value={composerSize}
          min={20}
          max={70}
          onChange={setComposerSize}
          reverse
        />
      )}
      {!changes?.bare && (
        <CommitForm
          unstaged={changes?.unstaged.length ?? 0}
          repositoryPath={repositoryPath}
          head={head}
          branch={branch}
          staged={changes?.staged.length ?? 0}
          conflicts={changes?.conflicts.length ?? 0}
          pending={committing}
          loading={busy || mutating || externalBusy || !!error || !changes}
          onCommit={createCommit}
          onCompose={createComposedCommits}
          onMessageChange={onCommitMessage}
          revision={refreshRevision}
          onReviewDiff={(path) => {
            const group = changes?.staged.length ? "staged" : "unstaged";
            if (!changes?.[group].some((file) => file.path === path)) return false;
            setSelection({ group, path, paths: [path] });
            return true;
          }}
        />
      )}
      {(conflict || error || changes?.bare) && (
        <div className={`repository-safety ${conflict ? "safety-conflict" : ""}`}>
          <Icon name={conflict ? "git-merge" : "circle-check"} size={13} />
          <span>
            {error
              ? t("changes.statusOutOfDate")
              : changes?.bare
                ? t("repository.bareTitle")
                : t("changes.conflictsToResolve", { count: changes!.conflicts.length })}
          </span>
        </div>
      )}
    </aside>
  );
}
