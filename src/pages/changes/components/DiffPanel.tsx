import { useI18n } from "@/core/i18n/i18n";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from "react";
import changesApi from "../services/api";
import { Menu } from "@tauri-apps/api/menu";
import { LogicalPosition } from "@tauri-apps/api/dpi";
import { toWindowPoint } from "@/core/utils/zoom";
import {
  splitBlocks,
  splitColumns,
  expandHunks,
  nextHunkIndex,
  hunkAtScroll,
  diffScrollPosition,
  isSelectableDiffLine,
  selectableLineIndices,
  toggleSelectedLine,
  type DiffMode,
  type FileDiff,
  type DiffLine,
  type LineSelection,
} from "@/core/diff/diff";
import { ignoresShortcuts } from "@/core/utils/keyboard";
import type { FileSelection } from "@/core/git/worktree";
import { highlightDiff, type HighlightedDiff } from "@/core/diff/syntax";
import "./DiffPanel.css";
import ConflictResolution from "./ConflictResolution";
import { fileActionErrors, runFileAction, type FileAction } from "../utils/file-actions";
import { Icon } from "@/core/components/icon/WorkspaceControls";
import { showToast } from "@/core/components/feedback/Toasts";
import FilePreview from "./FilePreview";
import FileHistoryPanel, { FileBlameView } from "./FileHistoryPanel";
import FileFind from "./FileFind";
import { defaultEditorPreferences, type EditorPreferences } from "@/core/preferences/editor-preferences";
import type { FileContent, HunkAction } from "../types/changes.types";
import { CodeCell, CodeText, LineSign, SplitBlockLine } from "@/core/components/diff/DiffLines";
import { DiffNavigation, DiffOptions, HunkActions } from "./DiffControls";
import { useDiffFiles } from "../hooks/use-diff-files";
import { DiscardHunkDialog } from "./DiscardHunkDialog";

const emptySyntax: HighlightedDiff = { old: new Map(), new: new Map() };
const groupLabels = {
  staged: "changes.group.staged",
  unstaged: "changes.group.unstaged",
  conflicts: "changes.group.conflicts",
};

export default function DiffPanel({
  active = true,
  repositoryPath,
  selection,
  commitId,
  refreshRevision,
  mode,
  onModeChange,
  onClose,
  maximized,
  onToggleMaximize,
  operation,
  externalBusy,
  onBusyChange,
  onRefresh,
  historyRequest,
  onHistoryRequestHandled,
  onSelectCommit,
  historyEnabled = true,
  initialView = "diff",
  head,
  embedded = false,
  ignoreWhitespace = false,
  onIgnoreWhitespaceChange,
  editorPreferences = defaultEditorPreferences,
  onWordWrapChange,
  onConflictResolved,
  diffEnabled = true,
}: {
  onConflictResolved?: (path: string) => void;
  ignoreWhitespace?: boolean;
  onIgnoreWhitespaceChange: (value: boolean) => void;
  onHistoryRequestHandled?: () => void;
  historyRequest?: { path: string; view: "history" | "blame" };
  onSelectCommit?: (id: string) => void;
  historyEnabled?: boolean;
  initialView?: "diff" | "history" | "blame";
  head?: string | null;
  /** A file opened at a revision from the palette is not part of that commit's changes, so it has no diff. */
  diffEnabled?: boolean;
  /** A revision inside the History tab: the outer panel already has the file header, maximize and close. */
  embedded?: boolean;
  active?: boolean;
  operation: { current: boolean };
  externalBusy: boolean;
  onBusyChange: (busy: boolean) => void;
  onRefresh: () => void;
  repositoryPath: string;
  selection: FileSelection | null;
  commitId?: string;
  refreshRevision: number;
  mode: DiffMode;
  onModeChange: (mode: DiffMode) => void;
  onClose: () => void;
  maximized: boolean;
  onToggleMaximize: () => void;
  editorPreferences?: EditorPreferences;
  onWordWrapChange?: (wordWrap: boolean) => void;
}) {
  const { t, message } = useI18n();
  const diffId = useId();
  const panel = useRef<HTMLElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const sideLabels = useRef<HTMLDivElement>(null);
  const [pending, setPending] = useState(false);
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const [discard, setDiscard] = useState<{
    index: number;
    patch: string;
    lines?: number[];
    deletesNewFile: boolean;
  } | null>(null);
  const [lineSelection, setLineSelection] = useState<LineSelection | null>(null);
  const [view, setView] = useState<"diff" | "code" | "preview" | "history" | "blame">(initialView);
  const [fileSnapshot, setFileSnapshot] = useState<{ identity: string; file: FileContent } | null>(null);
  const discardDialog = useRef<HTMLDialogElement>(null);
  const discardTrigger = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (discard && active) discardDialog.current?.showModal();
    else discardDialog.current?.close();
  }, [discard, active]);
  function closeDiscard() {
    setDiscard(null);
    requestAnimationFrame(() => {
      if (discardTrigger.current?.isConnected) discardTrigger.current.focus();
    });
  }
  async function actHunk(action: HunkAction, index: number, patch: string, selectedLines?: number[]) {
    if (!selection || commitId || ignoreWhitespace || operation.current || externalBusy || pending) return;
    operation.current = true;
    onBusyChange(true);
    setPending(true);
    setActionError("");
    setNotice("");
    try {
      await changesApi.applyHunk({
        path: repositoryPath,
        filePath: selection.path,
        group: selection.group,
        index,
        expectedPatch: patch,
        action,
        ...(selectedLines?.length ? { selectedLines } : {}),
      });
      if (currentIdentity.current !== identity) return;
      closeDiscard();
      setLineSelection(null);
      setNotice(
        selectedLines?.length
          ? action === "discard"
            ? t("hunk.linesDiscarded", { count: selectedLines.length })
            : action === "stage"
              ? t("hunk.linesStaged", { count: selectedLines.length })
              : t("hunk.linesUnstaged", { count: selectedLines.length })
          : action === "discard"
            ? t("hunk.discarded")
            : action === "stage"
              ? t("hunk.staged")
              : t("hunk.unstaged"),
      );
    } catch (cause) {
      if (currentIdentity.current === identity) setActionError(String(cause));
    } finally {
      operation.current = false;
      onBusyChange(false);
      setPending(false);
      onRefresh();
    }
  }
  const [activeHunk, setActiveHunk] = useState(0);
  const identity = JSON.stringify([repositoryPath, commitId, selection?.group, selection?.path]);
  const viewportIdentity = JSON.stringify([repositoryPath, commitId, selection?.path, ignoreWhitespace]);
  const currentIdentity = useRef(identity);
  currentIdentity.current = identity;
  const [snapshot, setSnapshot] = useState<{ identity: string; ignoreWhitespace: boolean; diff: FileDiff } | null>(
    null,
  );
  const fileDiff = snapshot?.identity === identity ? snapshot.diff : null;
  const diff = snapshot?.ignoreWhitespace === ignoreWhitespace ? fileDiff : null;
  const fileIdentity = JSON.stringify([identity, refreshRevision]);
  const fileContent = fileSnapshot?.identity === fileIdentity ? fileSnapshot.file : null;
  // History and blame read commits only: a local rename uses the path Git knows, and a local file is blamed at HEAD.
  const historyPath =
    !commitId && fileDiff?.status === "renamed"
      ? (fileDiff.originalPath ?? selection?.path ?? "")
      : (selection?.path ?? "");
  const blameRevision = commitId ?? head ?? null;
  const viewport = useRef({ identity: viewportIdentity, mode, top: 0, left: 0 });
  useEffect(() => {
    setNotice("");
    setActionError("");
    setDiscard(null);
    setLineSelection(null);
  }, [identity]);
  useEffect(() => {
    setLineSelection(null);
  }, [diff?.patch, ignoreWhitespace]);
  useEffect(() => {
    setView(diffEnabled ? initialView : initialView === "diff" ? "code" : initialView);
  }, [identity, initialView, diffEnabled]);
  useEffect(() => {
    if (historyRequest && historyRequest.path === selection?.path) {
      setView(historyRequest.view);
      onHistoryRequestHandled?.();
    }
  }, [historyRequest]);
  // A file opened at a revision has no diff to show: fall back to its contents.
  useEffect(() => {
    if (!diffEnabled && view === "diff") setView("code");
  }, [diffEnabled, view]);
  useEffect(() => {
    if (!notice) return;
    if (active) showToast({ text: notice });
    setNotice("");
  }, [notice]);
  const { busy, error, hunks, diffImage, unifiedContent } = useDiffFiles({
    selection,
    setSnapshot,
    commitId,
    repositoryPath,
    ignoreWhitespace,
    identity,
    refreshRevision,
    view,
    setFileSnapshot,
    fileIdentity,
    mode,
    diff,
  });
  const shownHunks = useMemo(
    () =>
      (unifiedContent === null ? null : expandHunks(hunks, unifiedContent)) ??
      hunks.map((hunk) => ({ ...hunk, before: [], after: [] })),
    [hunks, unifiedContent],
  );
  const syntax = useMemo(
    () =>
      view === "diff" && editorPreferences.syntaxHighlighting
        ? highlightDiff(
            shownHunks.map((hunk) => ({ ...hunk, lines: [...hunk.before, ...hunk.lines, ...hunk.after] })),
            selection?.path ?? "",
            diff?.originalPath,
          )
        : emptySyntax,
    [view, shownHunks, selection?.path, diff?.originalPath, editorPreferences.syntaxHighlighting],
  );
  const additions = hunks.reduce((total, hunk) => total + hunk.lines.filter((line) => line.kind === "added").length, 0);
  const removals = hunks.reduce(
    (total, hunk) => total + hunk.lines.filter((line) => line.kind === "removed").length,
    0,
  );
  const blocked = busy || !!error || !!diff?.binary || !!diff?.truncated;
  const hunkActionsDisabled =
    ignoreWhitespace ||
    blocked ||
    pending ||
    externalBusy ||
    ["renamed", "copied", "typechanged"].includes(diff?.status ?? "");
  const canSelectLines = !commitId && selection?.group !== "conflicts" && !hunkActionsDisabled;
  function requestDiscard(index: number, patch: string, lines?: number[]) {
    discardTrigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setActionError("");
    const totalChanged = hunks[index] ? selectableLineIndices(hunks[index]).length : 0;
    const deletesNewFile =
      diff?.status === "untracked" && hunks.length === 1 && (!lines?.length || lines.length === totalChanged);
    setDiscard({ index, patch, lines, deletesNewFile });
  }
  function toggleLine(hunkIndex: number, lineIndex: number, range: boolean) {
    if (!canSelectLines || !hunks[hunkIndex]) return;
    setLineSelection((current) => toggleSelectedLine(current, hunkIndex, lineIndex, hunks[hunkIndex].lines, range));
  }
  // Both split halves get the width of the widest line on either side, so they stay equal and the side labels line up.
  const splitWidth = useMemo(() => {
    if (mode !== "split") return undefined;
    if (editorPreferences.wordWrap) return "100%";
    const columns = Math.max(1, ...shownHunks.map((hunk) => splitColumns(hunk.lines, editorPreferences.tabWidth)));
    return `max(560px, 100%, calc(2 * (${editorPreferences.lineNumbers ? 48 : 0}px + 33px + ${columns}ch)))`;
  }, [mode, shownHunks, editorPreferences.wordWrap, editorPreferences.tabWidth, editorPreferences.lineNumbers]);
  useLayoutEffect(() => {
    const element = scroll.current;
    if (!element) return;
    const previous = viewport.current;
    if (!diff && previous.identity === viewportIdentity) return;
    const header = element.querySelectorAll<HTMLElement>(".diff-hunk")[activeHunk];
    const hunkTop = header
      ? header.getBoundingClientRect().top - element.getBoundingClientRect().top + element.scrollTop
      : 0;
    const position = diffScrollPosition(previous, viewportIdentity, mode, hunkTop);
    element.scrollTop = position.top;
    element.scrollLeft = position.left;
    if (sideLabels.current) sideLabels.current.scrollLeft = element.scrollLeft;
    const positions = Array.from(element.querySelectorAll<HTMLElement>(".diff-hunk")).map(
      (item) => item.getBoundingClientRect().top - element.getBoundingClientRect().top + element.scrollTop,
    );
    setActiveHunk(
      hunkAtScroll(positions, element.scrollTop, element.scrollHeight - element.clientHeight - element.scrollTop <= 2),
    );
    viewport.current = { identity: viewportIdentity, mode, top: element.scrollTop, left: element.scrollLeft };
  }, [viewportIdentity, diff, mode]);
  function navigate(direction: -1 | 1) {
    if (blocked || !hunks.length || !scroll.current) return;
    const next = nextHunkIndex(activeHunk, hunks.length, direction);
    const header = scroll.current.querySelectorAll<HTMLElement>(".diff-hunk")[next];
    if (!header) return;
    setActiveHunk(next);
    const top =
      header.getBoundingClientRect().top - scroll.current.getBoundingClientRect().top + scroll.current.scrollTop;
    scroll.current.scrollTo({
      top: Math.max(0, top),
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
    header.focus({ preventScroll: true });
  }
  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      if (
        !panel.current?.offsetParent ||
        event.defaultPrevented ||
        ignoresShortcuts(event.target) ||
        !event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey
      )
        return;
      // Alt+Z toggles word wrap, matching common editors; the physical key works whatever Option types on macOS.
      if (event.code === "KeyZ" && view === "diff" && selection && onWordWrapChange) {
        event.preventDefault();
        onWordWrapChange(!editorPreferences.wordWrap);
        return;
      }
      if (!["ArrowUp", "ArrowDown"].includes(event.key) || blocked || !hunks.length) return;
      event.preventDefault();
      navigate(event.key === "ArrowUp" ? -1 : 1);
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, [activeHunk, hunks, blocked, mode, view, selection, editorPreferences.wordWrap, onWordWrapChange]);
  // ⌘F / Ctrl+F searches the open file; the History tab leaves it to the revision shown inside it.
  const [findOpen, setFindOpen] = useState(false);
  const [findRequest, setFindRequest] = useState(0);
  const closeFind = () => {
    setFindOpen(false);
    scroll.current?.focus({ preventScroll: true });
  };
  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      if (!active || !panel.current?.offsetParent || event.defaultPrevented || view === "history" || !selection) return;
      if (event.key === "Escape" && findOpen && panel.current.contains(document.activeElement)) {
        event.preventDefault();
        closeFind();
        return;
      }
      if (event.key === "Escape" && lineSelection && !findOpen && !document.querySelector("dialog[open]")) {
        event.preventDefault();
        event.stopPropagation();
        setLineSelection(null);
        return;
      }
      if (
        !(event.metaKey || event.ctrlKey) ||
        event.altKey ||
        event.shiftKey ||
        event.key.toLowerCase() !== "f" ||
        document.querySelector("dialog[open]")
      )
        return;
      event.preventDefault();
      setFindOpen(true);
      setFindRequest((value) => value + 1);
    };
    window.addEventListener("keydown", keys, true);
    return () => window.removeEventListener("keydown", keys, true);
  }, [active, view, selection, findOpen, lineSelection]);
  async function fileAction(action: FileAction) {
    if (!selection) return;
    setActionError("");
    try {
      await runFileAction(repositoryPath, [selection.path], action);
      if (action === "copy") setNotice(t("file.pathCopied"));
    } catch (cause) {
      setActionError(`${t(fileActionErrors[action])}: ${String(cause)}`);
    }
  }
  // Right-clicking the file name offers the same file actions as the change list.
  const showFileMenu = (event: ReactMouseEvent) => {
    event.preventDefault();
    const missing = diff?.status === "deleted";
    void Menu.new({
      items: [
        {
          id: "open-editor",
          text: t("file.openInExternalEditor"),
          enabled: !missing,
          action: () => void fileAction("editor"),
        },
        {
          id: "open-default",
          text: t("file.openWithDefaultApp"),
          enabled: !missing,
          action: () => void fileAction("default"),
        },
        { id: "reveal", text: t("file.revealInFinder"), action: () => void fileAction("reveal") },
        { id: "copy-path", text: t("file.copyFullPath"), action: () => void fileAction("copy") },
      ],
    })
      .then((menu) => menu.popup(new LogicalPosition(...toWindowPoint(event.clientX, event.clientY))))
      .catch((cause) => setActionError(String(cause)));
  };
  const showLineMenu = (event: ReactMouseEvent, hunkIndex: number, lineIndex: number) => {
    if (!canSelectLines || !selection || !diff) return;
    if (window.getSelection()?.toString()) return;
    event.preventDefault();
    const targetLines =
      lineSelection && lineSelection.hunk === hunkIndex && lineSelection.lines.includes(lineIndex)
        ? lineSelection.lines
        : [lineIndex];
    const staged = selection.group === "staged";
    const items: Array<{ id: string; text: string; action: () => void } | { item: "Separator" }> = staged
      ? [
          {
            id: "unstage-lines",
            text: t("hunk.unstageLines", { count: targetLines.length }),
            action: () => void actHunk("unstage", hunkIndex, diff.patch, targetLines),
          },
        ]
      : [
          {
            id: "stage-lines",
            text: t("hunk.stageLines", { count: targetLines.length }),
            action: () => void actHunk("stage", hunkIndex, diff.patch, targetLines),
          },
          {
            id: "discard-lines",
            text: t("hunk.discardLines", { count: targetLines.length }),
            action: () => requestDiscard(hunkIndex, diff.patch, targetLines),
          },
        ];
    if (lineSelection) {
      items.push(
        { item: "Separator" as const },
        { id: "clear-line-selection", text: t("hunk.clearLineSelection"), action: () => setLineSelection(null) },
      );
    }
    void Menu.new({ items })
      .then((menu) => menu.popup(new LogicalPosition(...toWindowPoint(event.clientX, event.clientY))))
      .catch((cause) => setActionError(String(cause)));
  };
  // A conflicted text file opens the merge editor in place of the diff, like the graph gives way to the diff.
  // Binary conflicts open it too, in whole-file mode.
  if (!commitId && selection?.group === "conflicts" && !diff?.image)
    return (
      <ConflictResolution
        key={selection.path}
        repositoryPath={repositoryPath}
        filePath={selection.path}
        operation={operation}
        maximized={maximized}
        onToggleMaximize={onToggleMaximize}
        onBusyChange={onBusyChange}
        onClose={() => {
          onClose();
          onRefresh();
        }}
        onResolved={() => {
          if (onConflictResolved) onConflictResolved(selection.path);
          else onClose();
          onRefresh();
        }}
      />
    );
  const lineRow = (line: DiffLine, key: string | number, hunkIndex?: number) => {
    const selectable = hunkIndex !== undefined && canSelectLines && isSelectableDiffLine(line);
    const selected = selectable && lineSelection?.hunk === hunkIndex && lineSelection.lines.includes(line.index);
    const onToggle = selectable ? (shiftKey: boolean) => toggleLine(hunkIndex, line.index, shiftKey) : undefined;
    const onContextMenu = selectable
      ? (event: ReactMouseEvent) => showLineMenu(event, hunkIndex, line.index)
      : undefined;
    const onNumberMouseDown = selectable
      ? (event: ReactMouseEvent) => {
          if (event.shiftKey) event.preventDefault();
        }
      : undefined;
    const onNumberClick = selectable
      ? (event: ReactMouseEvent) => toggleLine(hunkIndex, line.index, event.shiftKey)
      : undefined;
    const numberClass = `diff-number${selectable ? " is-selectable" : ""}${selected ? " is-selected" : ""}`;
    return (
      <tr
        key={key}
        className={`${line.kind}${selected ? " is-selected" : ""}`}
        data-selected={selected ? "true" : undefined}
      >
        {editorPreferences.lineNumbers && (
          <>
            <td
              className={numberClass}
              onMouseDown={onNumberMouseDown}
              onClick={onNumberClick}
              onContextMenu={onContextMenu}
            >
              {line.oldLine}
            </td>
            <td
              className={numberClass}
              onMouseDown={onNumberMouseDown}
              onClick={onNumberClick}
              onContextMenu={onContextMenu}
            >
              {line.newLine}
            </td>
          </>
        )}
        <td className={`diff-code ${line.kind}${selected ? " is-selected" : ""}`} onContextMenu={onContextMenu}>
          <LineSign line={line} selectable={selectable} selected={selected} onToggle={onToggle} />
          {line.kind === "note" ? (
            t("diff.noNewlineAtEof")
          ) : (
            <CodeText line={line} side={line.kind === "removed" ? "old" : "new"} syntax={syntax} />
          )}
        </td>
      </tr>
    );
  };
  return (
    <section
      ref={panel}
      className="diff-panel"
      data-file-find={view === "history" ? undefined : "true"}
      aria-labelledby={`${diffId}-title`}
      aria-busy={busy || pending}
    >
      <div className="diff-toolbar" data-tauri-drag-region={maximized && !embedded ? true : undefined}>
        <div className="file-view-tabs" role="group" aria-label={t("diff.fileView")}>
          {(
            [
              ["diff", "diff.view.diff"],
              ["code", "diff.view.code"],
              ["preview", "diff.view.preview"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              aria-pressed={view === id}
              disabled={!selection || (id === "diff" && !diffEnabled)}
              title={id === "diff" && !diffEnabled ? t("diff.noDiffAtRevision") : undefined}
              onClick={() => setView(id)}
            >
              {t(label)}
            </button>
          ))}
          {historyEnabled && (
            <button
              data-file-history-trigger
              disabled={!selection}
              aria-pressed={view === "history"}
              onClick={() => setView("history")}
            >
              {t("file.history")}
            </button>
          )}
          {(historyEnabled || commitId) && (
            <button disabled={!selection} aria-pressed={view === "blame"} onClick={() => setView("blame")}>
              {t("file.blame")}
            </button>
          )}
        </div>
        {view === "diff" && (
          <>
            <DiffNavigation current={activeHunk} count={blocked ? 0 : hunks.length} onNavigate={navigate} />
            <DiffOptions
              ignoreWhitespace={ignoreWhitespace}
              whitespaceDisabled={!selection || pending || externalBusy}
              onIgnoreWhitespaceChange={onIgnoreWhitespaceChange}
              wordWrap={editorPreferences.wordWrap}
              wordWrapDisabled={!selection || !onWordWrapChange}
              onWordWrapChange={(value) => onWordWrapChange?.(value)}
            />
            <div className="diff-mode" role="group" aria-label={t("diff.display")}>
              <button
                disabled={blocked || !selection}
                aria-pressed={mode === "hunk"}
                onClick={() => onModeChange("hunk")}
                title={t("diff.hunkView")}
              >
                Hunk
              </button>
              <button
                disabled={blocked || !selection}
                aria-pressed={mode === "split"}
                onClick={() => onModeChange("split")}
                title={t("diff.sideBySideView")}
              >
                {t("diff.split")}
              </button>
              <button
                disabled={blocked || !selection}
                aria-pressed={mode === "inline"}
                onClick={() => onModeChange("inline")}
                title={t("diff.inlineView")}
              >
                {t("diff.unified")}
              </button>
            </div>
          </>
        )}
        {embedded ? (
          <button
            className="icon-button"
            aria-label={t("diff.showCommitInGraph")}
            title={t("diff.showCommitInGraph")}
            disabled={!onSelectCommit || !commitId}
            onClick={() => {
              if (commitId) onSelectCommit?.(commitId);
            }}
          >
            <Icon name="git-commit-horizontal" />
          </button>
        ) : (
          <button
            className="diff-maximize icon-button"
            aria-label={maximized ? t("diff.restore") : t("diff.maximize")}
            title={maximized ? t("diff.restore") : t("diff.maximize")}
            aria-pressed={maximized}
            onClick={onToggleMaximize}
          >
            <Icon name={maximized ? "minimize-2" : "maximize-2"} />
          </button>
        )}
      </div>
      {!embedded && (
        <header className="diff-header" onContextMenu={selection ? showFileMenu : undefined}>
          <Icon name="file" size={14} />
          <h2 id={`${diffId}-title`} title={selection?.path}>
            {selection?.path ?? t("diff.placeholderTitle")}
          </h2>
          {selection && (
            <>
              <span className="diff-group">
                {commitId ? `Commit ${commitId.slice(0, 7)}` : t(groupLabels[selection.group])}
              </span>
              {view === "diff" && !diff?.binary && (
                <span className="diff-counts">
                  <b>+{additions}</b>
                  <i>−{removals}</i>
                </span>
              )}
              <button
                className="icon-button"
                aria-label={t("file.openInExternalEditor")}
                title={t("file.openInExternalEditor")}
                disabled={diff?.status === "deleted"}
                onClick={() => void fileAction("editor")}
              >
                <Icon name="square-arrow-out-up-right" size={14} />
              </button>
              <button
                className="icon-button"
                aria-label={t("file.revealInFinder")}
                title={t("file.revealInFinder")}
                onClick={() => void fileAction("reveal")}
              >
                <Icon name="folders" size={14} />
              </button>
              <button
                className="icon-button"
                aria-label={t("file.copyFullPath")}
                title={t("file.copyFullPath")}
                onClick={() => void fileAction("copy")}
              >
                <Icon name="copy" size={14} />
              </button>
              <button
                className="close-diff icon-button"
                aria-label={t("diff.close")}
                title={t("diff.close")}
                onClick={onClose}
              >
                <Icon name="x" size={14} />
              </button>
            </>
          )}
        </header>
      )}
      {busy && selection && view === "diff" && (
        <div className="diff-loading" role="status">
          {t("diff.readingDifferences")}
        </div>
      )}
      {actionError && (
        <div className="error diff-error" role="alert">
          {message(actionError)}
        </div>
      )}
      <DiscardHunkDialog
        discardDialog={discardDialog}
        diffId={diffId}
        pending={pending}
        closeDiscard={closeDiscard}
        discard={discard}
        selection={selection}
        actionError={actionError}
        externalBusy={externalBusy}
        actHunk={actHunk}
      />
      {view === "diff" && selection && ignoreWhitespace && (
        <div className="diff-notice" role="status">
          {t("diff.whitespaceIgnoredNotice")}
          {!commitId && selection.group !== "conflicts" && <> {t("hunk.filterActiveHint")}</>}
        </div>
      )}
      {diff?.originalPath && (
        <div className="diff-notice">
          {t("diff.renamedLabel")} <code>{diff.originalPath}</code> → <code>{diff.path}</code>
        </div>
      )}
      {!commitId && selection?.group === "conflicts" && (diff?.binary || diff?.image) && (
        <div className="diff-notice conflict-notice" role="status">
          <strong>{t(diff.binary ? "diff.conflict.binary" : "diff.conflict.image")}</strong>
          <span>{t("diff.conflict.externalToolHint")}</span>
        </div>
      )}
      {diff?.conflict && <div className="diff-notice conflict-notice">{t("diff.conflict.unresolvedDescription")}</div>}
      {view === "diff" && selection && !error && hunks.length > 0 && (
        <div className={`diff-side-labels${mode === "split" ? " split" : ""}`} ref={sideLabels}>
          {mode === "split" ? (
            <div className="diff-side-track" style={{ width: splitWidth }}>
              <span>
                {commitId
                  ? t("diff.firstParentOrEmptyBase")
                  : selection.group === "staged"
                    ? "HEAD"
                    : selection.group === "conflicts"
                      ? t("diff.ourVersion")
                      : t("diff.index")}
              </span>
              <span>
                {commitId
                  ? `Commit ${commitId.slice(0, 7)}`
                  : selection.group === "staged"
                    ? t("diff.index")
                    : t("diff.workingDirectory")}
              </span>
            </div>
          ) : (
            <span>
              {t("diff.previousVersion")}{" "}
              {commitId
                ? `Commit ${commitId.slice(0, 7)}`
                : selection.group === "staged"
                  ? t("diff.index")
                  : t("diff.workingDirectory")}
            </span>
          )}
          <span className="diff-counts">
            <b>+{additions}</b>
            <i>−{removals}</i>
          </span>
        </div>
      )}
      {view === "blame" && !commitId && selection && (
        <div className="diff-notice" role="status">
          {t("diff.localChangesNotIncluded")}
        </div>
      )}
      {view !== "history" && selection && (
        <FileFind open={findOpen} scope={scroll} focusRequest={findRequest} onClose={closeFind} />
      )}
      {view === "history" && selection ? (
        <FileHistoryPanel
          key={identity}
          repositoryPath={repositoryPath}
          filePath={historyPath}
          commitId={commitId}
          onClose={() => {
            setView("diff");
            requestAnimationFrame(() =>
              panel.current?.querySelector<HTMLButtonElement>("[data-file-history-trigger]")?.focus(),
            );
          }}
          renderRevision={(revision) => (
            <DiffPanel
              key={`${revision.id}:${revision.path}`}
              active={active}
              ignoreWhitespace={ignoreWhitespace}
              onIgnoreWhitespaceChange={onIgnoreWhitespaceChange}
              repositoryPath={repositoryPath}
              selection={{ group: "staged", path: revision.path }}
              commitId={revision.id}
              refreshRevision={0}
              mode={mode}
              onModeChange={onModeChange}
              onClose={onClose}
              maximized={maximized}
              onToggleMaximize={onToggleMaximize}
              operation={operation}
              externalBusy={externalBusy}
              onBusyChange={onBusyChange}
              onRefresh={onRefresh}
              editorPreferences={editorPreferences}
              onWordWrapChange={onWordWrapChange}
              onSelectCommit={onSelectCommit}
              historyEnabled={false}
              embedded
            />
          )}
        />
      ) : (
        <div
          ref={scroll}
          className="diff-scroll"
          data-refreshing={busy && !!diff ? "true" : undefined}
          onScroll={(event) => {
            const element = event.currentTarget;
            if (diff)
              viewport.current = { identity: viewportIdentity, mode, top: element.scrollTop, left: element.scrollLeft };
            if (sideLabels.current) sideLabels.current.scrollLeft = element.scrollLeft;
            const positions = Array.from(element.querySelectorAll<HTMLElement>(".diff-hunk")).map(
              (header) => header.getBoundingClientRect().top - element.getBoundingClientRect().top + element.scrollTop,
            );
            setActiveHunk(
              hunkAtScroll(
                positions,
                element.scrollTop,
                element.scrollHeight - element.clientHeight - element.scrollTop <= 2,
              ),
            );
          }}
          tabIndex={0}
          role="region"
          aria-label={
            view === "diff"
              ? mode === "split"
                ? t("diff.sideBySide")
                : mode === "hunk"
                  ? t("diff.hunkDiff")
                  : t("diff.inline")
              : view === "blame"
                ? t("diff.fileBlame")
                : view === "code"
                  ? t("diff.fileContents")
                  : t("diff.filePreview")
          }
        >
          {view === "blame" ? (
            blameRevision ? (
              <FileBlameView
                key={`${blameRevision}:${historyPath}`}
                repositoryPath={repositoryPath}
                filePath={historyPath}
                commitId={blameRevision}
                onCommit={onSelectCommit}
              />
            ) : (
              <p className="diff-message" role="status">
                {t("diff.noHistoryInReference")}
              </p>
            )
          ) : view !== "diff" ? (
            busy && !fileContent ? (
              <p className="diff-message" role="status">
                {t(view === "code" ? "diff.readingFileContents" : "diff.preparingPreview")}
              </p>
            ) : error ? (
              <p className="diff-message error" role="alert">
                {message(error)}
              </p>
            ) : fileContent && selection ? (
              <FilePreview
                path={selection.path}
                file={fileContent}
                syntaxHighlighting={editorPreferences.syntaxHighlighting}
                lineNumbers={editorPreferences.lineNumbers}
                codeOnly={view === "code"}
              />
            ) : null
          ) : !selection ? (
            <div className="diff-empty">
              <Icon name="file" size={28} />
              <p>{t("diff.selectFile")}</p>
              <span>{t("settings.editor.keywords")}</span>
            </div>
          ) : error ? (
            <div className="error diff-error" role="alert">
              <strong>{t("diff.error.readFailed")}</strong>
              <p>{message(error)}</p>
            </div>
          ) : diff?.binary ? (
            diffImage ? (
              <div className="image-preview diff-image">
                <img src={diffImage} alt={t("filePreview.label", { path: selection.path })} />
              </div>
            ) : (
              <p className="diff-message">{t("diff.binaryFile")}</p>
            )
          ) : diff?.truncated ? (
            <p className="diff-message">{t("diff.tooLarge")}</p>
          ) : busy && !diff ? null : hunks.length === 0 ? (
            <p className="diff-message">
              {(diff?.message ? message(diff.message) : "") ||
                (ignoreWhitespace
                  ? t("diff.noDifferencesWithWhitespaceFilter")
                  : diff?.status === "renamed"
                    ? t("diff.renamedWithoutChanges")
                    : t("diff.noTextDifferences"))}
            </p>
          ) : (
            <table
              className={`diff-table ${mode}${editorPreferences.lineNumbers ? " has-line-numbers" : ""}${editorPreferences.wordWrap ? " wrap" : ""}`}
              style={splitWidth ? { width: splitWidth } : undefined}
              aria-label={t("diff.changedLines")}
            >
              <colgroup>
                {mode === "split" ? (
                  editorPreferences.lineNumbers ? (
                    <>
                      <col className="number-column" />
                      <col />
                      <col className="number-column" />
                      <col />
                    </>
                  ) : (
                    <>
                      <col />
                      <col />
                    </>
                  )
                ) : editorPreferences.lineNumbers ? (
                  <>
                    <col className="number-column" />
                    <col className="number-column" />
                    <col />
                  </>
                ) : (
                  <col />
                )}
              </colgroup>
              {shownHunks.map((hunk, index) => {
                const selectedForHunk = lineSelection?.hunk === index ? lineSelection.lines : [];
                return (
                  <tbody key={index}>
                    {hunk.before.map((line, lineIndex) => lineRow(line, `before-${lineIndex}`))}
                    <tr
                      className={`diff-hunk${selectedForHunk.length ? " has-selection" : ""}`}
                      tabIndex={-1}
                      aria-current={index === activeHunk ? "true" : undefined}
                    >
                      <td
                        colSpan={
                          mode === "split"
                            ? editorPreferences.lineNumbers
                              ? 4
                              : 2
                            : editorPreferences.lineNumbers
                              ? 3
                              : 1
                        }
                      >
                        <span className="hunk-header-content">
                          <span>{hunk.header}</span>
                          {!commitId && selection?.group !== "conflicts" && (
                            <HunkActions
                              staged={selection?.group === "staged"}
                              disabledReason={ignoreWhitespace ? t("hunk.ignoreWhitespaceActiveHint") : undefined}
                              disabled={hunkActionsDisabled}
                              selectedCount={selectedForHunk.length}
                              onClearSelection={() => setLineSelection(null)}
                              onAction={(action) => {
                                const lines = selectedForHunk.length ? selectedForHunk : undefined;
                                if (action === "discard") requestDiscard(index, diff!.patch, lines);
                                else void actHunk(action, index, diff!.patch, lines);
                              }}
                            />
                          )}
                        </span>
                      </td>
                    </tr>
                    {mode === "split"
                      ? splitBlocks(hunk.lines).map((block, blockIndex) => {
                          if (block.kind === "context") {
                            return (
                              <tr key={blockIndex}>
                                <CodeCell
                                  line={block.line}
                                  side="old"
                                  syntax={syntax}
                                  lineNumbers={editorPreferences.lineNumbers}
                                />
                                <CodeCell
                                  line={block.line}
                                  side="new"
                                  syntax={syntax}
                                  lineNumbers={editorPreferences.lineNumbers}
                                />
                              </tr>
                            );
                          }
                          const sideSpan = editorPreferences.lineNumbers ? 2 : 1;
                          return (
                            <tr key={blockIndex} className="diff-split-change-row">
                              <td colSpan={sideSpan} className="diff-split-pane diff-split-pane-left">
                                {block.left.map((line, i) => {
                                  const lineIndex = isSelectableDiffLine(line) ? line.index : null;
                                  return (
                                    <SplitBlockLine
                                      key={i}
                                      line={line}
                                      side="old"
                                      syntax={syntax}
                                      lineNumbers={editorPreferences.lineNumbers}
                                      selectable={canSelectLines}
                                      selected={lineIndex !== null && selectedForHunk.includes(lineIndex)}
                                      onToggle={
                                        lineIndex !== null
                                          ? (shiftKey) => toggleLine(index, lineIndex, shiftKey)
                                          : undefined
                                      }
                                      onContextMenu={
                                        lineIndex !== null
                                          ? (event) => showLineMenu(event, index, lineIndex)
                                          : undefined
                                      }
                                    />
                                  );
                                })}
                              </td>
                              <td colSpan={sideSpan} className="diff-split-pane diff-split-pane-right">
                                {block.right.map((line, i) => {
                                  const lineIndex = isSelectableDiffLine(line) ? line.index : null;
                                  return (
                                    <SplitBlockLine
                                      key={i}
                                      line={line}
                                      side="new"
                                      syntax={syntax}
                                      lineNumbers={editorPreferences.lineNumbers}
                                      selectable={canSelectLines}
                                      selected={lineIndex !== null && selectedForHunk.includes(lineIndex)}
                                      onToggle={
                                        lineIndex !== null
                                          ? (shiftKey) => toggleLine(index, lineIndex, shiftKey)
                                          : undefined
                                      }
                                      onContextMenu={
                                        lineIndex !== null
                                          ? (event) => showLineMenu(event, index, lineIndex)
                                          : undefined
                                      }
                                    />
                                  );
                                })}
                              </td>
                            </tr>
                          );
                        })
                      : hunk.lines.map((line, lineIndex) => lineRow(line, lineIndex, index))}
                    {hunk.after.map((line, lineIndex) => lineRow(line, `after-${lineIndex}`))}
                  </tbody>
                );
              })}
            </table>
          )}
        </div>
      )}
    </section>
  );
}
