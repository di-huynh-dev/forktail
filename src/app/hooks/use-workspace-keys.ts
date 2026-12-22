import { type Dispatch, type RefObject, type SetStateAction, useEffect } from "react";
import { ignoresShortcuts, nextItemIndex } from "@/core/utils/keyboard";
import type { FileDraft } from "@/pages/changes/components/FileEditor";
import type { FileSelection } from "@/core/git/worktree";

export function useWorkspaceKeys({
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
}: {
  workspace: RefObject<HTMLDivElement | null>;
  active: boolean;
  overlayOpen: boolean;
  fileDraft: FileDraft | null;
  closeDiff: () => void;
  diffMaximized: boolean;
  diffSelection: FileSelection | null;
  setDiffMaximized: Dispatch<SetStateAction<boolean>>;
  selectedCommit: string | null;
  setSelectedCommit: Dispatch<SetStateAction<string | null>>;
  setCommitFile: Dispatch<SetStateAction<string | null>>;
  setSelection: Dispatch<SetStateAction<FileSelection | null>>;
  selection: FileSelection | null;
  commitFile: string | null;
}) {
  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      const root = workspace.current;
      if (
        !active ||
        overlayOpen ||
        fileDraft ||
        !root?.getClientRects().length ||
        event.defaultPrevented ||
        ignoresShortcuts(event.target)
      )
        return;
      const key = event.key.toLowerCase();
      const focusGraph = () => {
        closeDiff();
        requestAnimationFrame(() =>
          (
            root.querySelector<HTMLButtonElement>('.commit-select[aria-pressed="true"]') ??
            root.querySelector<HTMLElement>(".graph-scroll")
          )?.focus({ preventScroll: true }),
        );
      };
      // Full screen is a layer above the file view: Esc leaves it first and keeps the file open.
      if (key === "escape" && diffMaximized && diffSelection) {
        event.preventDefault();
        setDiffMaximized(false);
        return;
      }
      if (key === "escape" && diffSelection) {
        const row = Array.from(root.querySelectorAll<HTMLButtonElement>(".changed-file")).find(
          (row) =>
            row.dataset.filePath === diffSelection.path &&
            row.dataset.fileGroup === (selectedCommit ? "commit" : diffSelection.group),
        );
        event.preventDefault();
        closeDiff();
        // A file opened from the palette has no row in the changes list: fall back to the graph.
        requestAnimationFrame(() =>
          (row ?? root.querySelector<HTMLElement>(".graph-scroll"))?.focus({ preventScroll: true }),
        );
        return;
      }
      if (key === "escape" && selectedCommit) {
        event.preventDefault();
        setSelectedCommit(null);
        setCommitFile(null);
        setSelection(null);
        requestAnimationFrame(() => root.querySelector<HTMLElement>(".graph-scroll")?.focus({ preventScroll: true }));
        return;
      }
      const files = () =>
        Array.from(root.querySelectorAll<HTMLButtonElement>(".changed-file")).filter(
          (row) => row.offsetParent !== null,
        );
      const openFile = (row: HTMLButtonElement | undefined) => {
        if (!row) return;
        row.click();
        requestAnimationFrame(() => {
          row.focus({ preventScroll: true });
          row.scrollIntoView({ block: "nearest" });
        });
      };
      if ((event.metaKey || event.ctrlKey) && !event.shiftKey && !event.altKey && (key === "1" || key === "2")) {
        event.preventDefault();
        if (key === "1") focusGraph();
        else
          openFile(
            files().find(
              (row) =>
                row.dataset.filePath === diffSelection?.path &&
                row.dataset.fileGroup === (selectedCommit ? "commit" : diffSelection?.group),
            ) ?? files()[0],
          );
        return;
      }
      if (event.metaKey || event.ctrlKey) return;
      if (event.altKey || event.shiftKey) return;
      const inFiles = event.target instanceof Element && !!event.target.closest(".changes-panel");
      const inFolder = event.target instanceof Element && !!event.target.closest("summary");
      if ((key === "escape" || key === "arrowleft" || key === "h") && diffSelection && !inFolder) {
        event.preventDefault();
        focusGraph();
      } else if ((key === "arrowright" || key === "l") && !inFolder && !diffSelection) {
        event.preventDefault();
        openFile(files()[0]);
      } else if (diffSelection && !inFiles && ["arrowup", "arrowdown", "j", "k"].includes(key)) {
        if ((diffSelection.paths?.length ?? 1) > 1) return;
        event.preventDefault();
        const rows = files();
        const index = rows.findIndex(
          (row) =>
            row.dataset.filePath === diffSelection.path &&
            row.dataset.fileGroup === (selectedCommit ? "commit" : diffSelection.group),
        );
        openFile(rows[nextItemIndex(index, rows.length, key === "arrowup" || key === "k")]);
      }
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, [active, overlayOpen, selection, selectedCommit, commitFile, diffMaximized, fileDraft]);
}
